import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class ApiException implements Exception {
  final int statusCode;
  final String message;
  final String? code;

  ApiException({
    required this.statusCode,
    required this.message,
    this.code,
  });

  @override
  String toString() => message;
}

class ApiService {
  static const String _accessTokenKey = 'siaga_access_token';
  static const String _refreshTokenKey = 'siaga_refresh_token';
  static const String _userJsonKey = 'siaga_user_json';

  static String get baseUrl {
    if (kIsWeb) {
      return 'http://127.0.0.1:5000/api/v1';
    }
    if (defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:5000/api/v1';
    }
    return 'http://127.0.0.1:5000/api/v1';
  }

  static Future<String?> getAccessToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_accessTokenKey);
  }

  static Future<String?> getRefreshToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_refreshTokenKey);
  }

  static Future<Map<String, dynamic>?> getSavedUser() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_userJsonKey);
    if (raw == null || raw.isEmpty) return null;
    return jsonDecode(raw) as Map<String, dynamic>;
  }

  static Future<void> saveSession({
    required String accessToken,
    required String refreshToken,
    Map<String, dynamic>? user,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_accessTokenKey, accessToken);
    await prefs.setString(_refreshTokenKey, refreshToken);
    if (user != null) {
      await prefs.setString(_userJsonKey, jsonEncode(user));
    }
  }

  static Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_accessTokenKey);
    await prefs.remove(_refreshTokenKey);
    await prefs.remove(_userJsonKey);
  }

  static Future<Map<String, dynamic>> login(
    String email,
    String password,
  ) async {
    final response = await http
        .post(
          Uri.parse('$baseUrl/auth/login'),
          headers: const {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
          },
          body: jsonEncode({
            'email': email.trim(),
            'password': password,
          }),
        )
        .timeout(const Duration(seconds: 5));

    final body = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode >= 400 || body['success'] == false) {
      throw ApiException(
        statusCode: response.statusCode,
        message: (body['message'] as String?) ?? 'Login gagal.',
        code: (body['error'] as Map<String, dynamic>?)?['code'] as String?,
      );
    }

    final data = body['data'] as Map<String, dynamic>;
    await saveSession(
      accessToken: data['accessToken'] as String,
      refreshToken: data['refreshToken'] as String,
      user: data['user'] as Map<String, dynamic>?,
    );
    return data;
  }

  static Future<Map<String, dynamic>> loginWithGoogle(String idToken) async {
    final response = await http
        .post(
          Uri.parse('$baseUrl/auth/google'),
          headers: const {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
          },
          body: jsonEncode({'idToken': idToken}),
        )
        .timeout(const Duration(seconds: 6));

    final body = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode >= 400 || body['success'] == false) {
      throw ApiException(
        statusCode: response.statusCode,
        message: (body['message'] as String?) ?? 'Login Google gagal.',
        code: (body['error'] as Map<String, dynamic>?)?['code'] as String?,
      );
    }

    final data = body['data'] as Map<String, dynamic>;
    await saveSession(
      accessToken: data['accessToken'] as String,
      refreshToken: data['refreshToken'] as String,
      user: data['user'] as Map<String, dynamic>?,
    );
    return data;
  }

  static Future<bool> refreshTokens() async {
    final refreshToken = await getRefreshToken();
    if (refreshToken == null || refreshToken.isEmpty) return false;

    try {
      final response = await http
          .post(
            Uri.parse('$baseUrl/auth/refresh'),
            headers: const {
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            },
            body: jsonEncode({'refreshToken': refreshToken}),
          )
          .timeout(const Duration(seconds: 5));

      if (response.statusCode != 200) return false;
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      final data = body['data'] as Map<String, dynamic>?;
      if (data == null) return false;

      await saveSession(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
      );
      return true;
    } catch (_) {
      return false;
    }
  }

  static Future<void> logout() async {
    try {
      final token = await getAccessToken();
      if (token != null) {
        await http
            .post(
              Uri.parse('$baseUrl/auth/logout'),
              headers: {
                'Accept': 'application/json',
                'Authorization': 'Bearer $token',
              },
            )
            .timeout(const Duration(seconds: 3));
      }
    } catch (_) {
      // Ignore network errors on logout
    } finally {
      await clearSession();
    }
  }

  static Future<Map<String, dynamic>> _request(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool retryOn401 = true,
  }) async {
    final token = await getAccessToken();
    final uri = Uri.parse('$baseUrl$path');
    final headers = <String, String>{
      'Accept': 'application/json',
      if (body != null) 'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };

    late http.Response response;
    if (method == 'GET') {
      response = await http.get(uri, headers: headers).timeout(const Duration(seconds: 6));
    } else if (method == 'POST') {
      response = await http
          .post(uri, headers: headers, body: body != null ? jsonEncode(body) : null)
          .timeout(const Duration(seconds: 6));
    } else if (method == 'PATCH') {
      response = await http
          .patch(uri, headers: headers, body: body != null ? jsonEncode(body) : null)
          .timeout(const Duration(seconds: 6));
    } else {
      throw UnsupportedError('Unsupported HTTP method $method');
    }

    if (response.statusCode == 401 && retryOn401) {
      final refreshed = await refreshTokens();
      if (refreshed) {
        return _request(method, path, body: body, retryOn401: false);
      }
    }

    final decoded = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode >= 400 || decoded['success'] == false) {
      throw ApiException(
        statusCode: response.statusCode,
        message: (decoded['message'] as String?) ?? 'Permintaan ke server gagal.',
        code: (decoded['error'] as Map<String, dynamic>?)?['code'] as String?,
      );
    }
    return decoded;
  }

  static Future<Map<String, dynamic>> getJson(String path) =>
      _request('GET', path);

  static Future<Map<String, dynamic>> postJson(
    String path, {
    Map<String, dynamic>? body,
  }) =>
      _request('POST', path, body: body);

  static Future<Map<String, dynamic>> patchJson(
    String path, {
    Map<String, dynamic>? body,
  }) =>
      _request('PATCH', path, body: body);

  // Typed Domain Endpoints
  static Future<List<dynamic>> getLatestTelemetry() async {
    final res = await getJson('/telemetry/latest');
    return (res['data'] as List<dynamic>?) ?? [];
  }

  static Future<List<dynamic>> getTelemetryHistory({int limit = 40}) async {
    final res = await getJson('/telemetry/history?page=1&limit=$limit');
    return (res['data'] as List<dynamic>?) ?? [];
  }

  static Future<Map<String, dynamic>> getGateCommandById(String id) async {
    final res = await getJson('/gate-commands/$id');
    return (res['data'] as Map<String, dynamic>?) ?? {};
  }

  static Future<void> approveRecommendation(String recId) async {
    await postJson('/recommendations/$recId/approve');
  }

  static Future<List<dynamic>> getGates() async {
    final res = await getJson('/gates?limit=50');
    return (res['data'] as List<dynamic>?) ?? [];
  }

  static Future<List<dynamic>> getRecommendations() async {
    final res = await getJson('/recommendations?limit=50');
    return (res['data'] as List<dynamic>?) ?? [];
  }

  static Future<List<dynamic>> getWarnings() async {
    final res = await getJson('/warnings?limit=50');
    return (res['data'] as List<dynamic>?) ?? [];
  }

  static Future<List<dynamic>> getGateOperationLogs() async {
    final res = await getJson('/gate-operation-logs?limit=50');
    return (res['data'] as List<dynamic>?) ?? [];
  }

  static Future<Map<String, dynamic>> createAndApproveGateCommand({
    required String gateId,
    required int targetOpening,
    String? recommendationId,
  }) async {
    final commandType = targetOpening == 100
        ? 'OPEN'
        : (targetOpening == 0 ? 'CLOSE' : 'SET_PERCENTAGE');

    final created = await postJson('/gate-commands', body: {
      'gateId': gateId,
      'commandType': commandType,
      if (commandType == 'SET_PERCENTAGE') 'targetOpening': targetOpening,
      'source': recommendationId != null ? 'AI_RECOMMENDATION' : 'MANUAL',
      'recommendationId': ?recommendationId,
    });
    final cmdId = (created['data'] as Map<String, dynamic>)['id'] as String;
    final approved = await postJson('/gate-commands/$cmdId/approve');
    return approved['data'] as Map<String, dynamic>;
  }

  static Future<void> rejectRecommendation(String recId, {String? reason}) async {
    await postJson(
      '/recommendations/$recId/reject',
      body: {if (reason != null && reason.isNotEmpty) 'reason': reason},
    );
  }

  static Future<void> acknowledgeWarning(String warningId) async {
    await patchJson('/warnings/$warningId/acknowledge');
  }
}
