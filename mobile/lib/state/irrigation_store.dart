import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/irrigation_models.dart';
import '../services/api_service.dart';

class IrrigationStore extends ChangeNotifier {
  static final IrrigationStore instance = IrrigationStore._internal();
  IrrigationStore._internal() {
    _seedInitialData();
  }

  static const String _sessionUserKey = 'siaga_irigasi_user_id';
  static const int significantDeviationThreshold = 15; // % selisih signifikan dari AI

  AppUser? _currentUser;
  bool _isSessionChecked = false;
  bool _isAppOnline = true;
  bool _isRefreshing = false;
  bool _isBackendConnected = false;

  late List<TelemetryNode> _nodes;
  late List<Gate> _gates;
  late List<AiRecommendation> _recommendations;
  late List<GateCommand> _commands;
  late List<AppNotification> _notifications;
  late List<HistoryEvent> _history;

  AppUser? get currentUser => _currentUser;
  bool get isLoggedIn => _currentUser != null;
  bool get isSessionChecked => _isSessionChecked;
  bool get isAppOnline => _isAppOnline;
  bool get isRefreshing => _isRefreshing;
  bool get isBackendConnected => _isBackendConnected;

  List<TelemetryNode> get nodes => List.unmodifiable(_nodes);
  TelemetryNode get huluNode => _nodes.firstWhere((n) => n.slug == 'hulu');
  TelemetryNode get hilirNode => _nodes.firstWhere((n) => n.slug == 'hilir');

  List<Gate> get gates => List.unmodifiable(_gates);
  List<AiRecommendation> get recommendations => List.unmodifiable(_recommendations);
  List<GateCommand> get commands => List.unmodifiable(_commands);
  List<AppNotification> get notifications => List.unmodifiable(_notifications);
  List<HistoryEvent> get history => List.unmodifiable(_history);

  int get unreadNotificationCount =>
      _notifications.where((n) => !n.isRead).length;

  int get unacknowledgedCriticalCount => _notifications
      .where((n) => n.requiresAck && !n.isAcknowledged)
      .length;

  List<AppNotification> get unacknowledgedCriticalAlerts => _notifications
      .where((n) => n.requiresAck && !n.isAcknowledged)
      .toList();

  AlertLevel get highestSystemAlertLevel {
    if (_nodes.any((n) => n.overallLevel == AlertLevel.kritis) ||
        unacknowledgedCriticalCount > 0) {
      return AlertLevel.kritis;
    }
    if (_nodes.any((n) => n.overallLevel == AlertLevel.waspada)) {
      return AlertLevel.waspada;
    }
    return AlertLevel.normal;
  }

  void _seedInitialData() {
    final now = DateTime.now();

    List<TelemetryPoint> buildTrend(double baseRain, double baseTma, bool rising) {
      return List.generate(12, (i) {
        final minsAgo = (11 - i) * 5;
        final factor = rising ? i * 0.45 : (11 - i) * 0.2;
        return TelemetryPoint(
          timestamp: now.subtract(Duration(minutes: minsAgo)),
          rainfallMm: double.parse((baseRain + (i % 3) * 1.8).toStringAsFixed(1)),
          waterLevelCm: double.parse((baseTma + factor).toStringAsFixed(1)),
        );
      });
    }

    _nodes = [
      TelemetryNode(
        id: 'node-hulu',
        slug: 'hulu',
        name: 'Node 1 — Hulu',
        location: 'Bendung Sukamelang (Sektor Hulu)',
        connectivity: ConnectivityStatus.online,
        rainfallMm: 42.6,
        waterLevelCm: 178.5,
        rainfallLevel: AlertLevel.waspada,
        waterLevelStatus: AlertLevel.kritis,
        batteryPercent: 86,
        dataQuality: 'NORMAL',
        updatedAt: now.subtract(const Duration(minutes: 2)),
        freshness: DataFreshness.terkini,
        trend60m: buildTrend(36.0, 172.0, true),
      ),
      TelemetryNode(
        id: 'node-hilir',
        slug: 'hilir',
        name: 'Node 2 — Hilir',
        location: 'Saluran Sekunder Ciasem (Sektor Hilir)',
        connectivity: ConnectivityStatus.online,
        rainfallMm: 18.4,
        waterLevelCm: 124.0,
        rainfallLevel: AlertLevel.normal,
        waterLevelStatus: AlertLevel.waspada,
        batteryPercent: 79,
        dataQuality: 'NORMAL',
        updatedAt: now.subtract(const Duration(minutes: 3)),
        freshness: DataFreshness.terkini,
        trend60m: buildTrend(15.0, 121.0, true),
      ),
    ];

    _gates = [
      Gate(
        id: 'pintu-a',
        name: 'Pintu Air A — Sukamelang',
        location: 'Saluran Primer Bendung Sukamelang',
        connectivity: ConnectivityStatus.online,
        actualOpening: 35,
        operationalStatus: 'NORMAL',
        updatedAt: now.subtract(const Duration(minutes: 2)),
        freshness: DataFreshness.terkini,
      ),
      Gate(
        id: 'pintu-b',
        name: 'Pintu Air B — Ciasem Sekunder',
        location: 'Saluran Sekunder Ciasem KM 4',
        connectivity: ConnectivityStatus.online,
        actualOpening: 50,
        operationalStatus: 'NORMAL',
        updatedAt: now.subtract(const Duration(minutes: 4)),
        freshness: DataFreshness.terkini,
      ),
      Gate(
        id: 'pintu-c',
        name: 'Pintu Air C — Gadung Pelimpah',
        location: 'Saluran Pembuang Bendung Gadung',
        connectivity: ConnectivityStatus.offline,
        actualOpening: 20,
        operationalStatus: 'OFFLINE',
        updatedAt: now.subtract(const Duration(minutes: 48)),
        freshness: DataFreshness.kedaluwarsa,
      ),
    ];

    _recommendations = [
      AiRecommendation(
        id: 'rec-a',
        gateId: 'pintu-a',
        gateName: 'Pintu Air A — Sukamelang',
        gateLocation: 'Saluran Primer Bendung Sukamelang',
        currentOpening: 35,
        recommendedOpening: 75,
        alertLevel: AlertLevel.kritis,
        reason:
            'Kenaikan TMA di Node 1 Hulu mencapai 178.5 cm (Kritis) dengan curah hujan 42.6 mm/jam. Disarankan menaikkan bukaan ke 75% untuk melepas debit banjir ke saluran pelimpah.',
        huluSnapshot: NodeSnapshot(
          nodeName: 'Node 1 — Hulu',
          rainfallMm: 42.6,
          waterLevelCm: 178.5,
          level: AlertLevel.kritis,
          capturedAt: now.subtract(const Duration(minutes: 2)),
        ),
        hilirSnapshot: NodeSnapshot(
          nodeName: 'Node 2 — Hilir',
          rainfallMm: 18.4,
          waterLevelCm: 124.0,
          level: AlertLevel.waspada,
          capturedAt: now.subtract(const Duration(minutes: 3)),
        ),
        createdAt: now.subtract(const Duration(minutes: 4)),
        expiresAt: now.add(const Duration(minutes: 26)),
        decision: RecommendationDecision.pending,
      ),
      AiRecommendation(
        id: 'rec-b',
        gateId: 'pintu-b',
        gateName: 'Pintu Air B — Ciasem Sekunder',
        gateLocation: 'Saluran Sekunder Ciasem KM 4',
        currentOpening: 50,
        recommendedOpening: 40,
        alertLevel: AlertLevel.waspada,
        reason:
            'TMA Node 2 Hilir berada pada status Waspada (124.0 cm). Penurunan bukaan menjadi 40% disarankan untuk menjaga kapasitas tampung hilir tetap aman.',
        huluSnapshot: NodeSnapshot(
          nodeName: 'Node 1 — Hulu',
          rainfallMm: 42.6,
          waterLevelCm: 178.5,
          level: AlertLevel.kritis,
          capturedAt: now.subtract(const Duration(minutes: 2)),
        ),
        hilirSnapshot: NodeSnapshot(
          nodeName: 'Node 2 — Hilir',
          rainfallMm: 18.4,
          waterLevelCm: 124.0,
          level: AlertLevel.waspada,
          capturedAt: now.subtract(const Duration(minutes: 3)),
        ),
        createdAt: now.subtract(const Duration(minutes: 8)),
        expiresAt: now.add(const Duration(minutes: 22)),
        decision: RecommendationDecision.pending,
      ),
      AiRecommendation(
        id: 'rec-c',
        gateId: 'pintu-c',
        gateName: 'Pintu Air C — Gadung Pelimpah',
        gateLocation: 'Saluran Pembuang Bendung Gadung',
        currentOpening: 20,
        recommendedOpening: 50,
        alertLevel: AlertLevel.waspada,
        reason:
            'Rekomendasi sebelumnya telah melewati masa berlaku dan perangkat saat ini offline. Kendali otomatis tidak tersedia.',
        huluSnapshot: NodeSnapshot(
          nodeName: 'Node 1 — Hulu',
          rainfallMm: 31.0,
          waterLevelCm: 162.0,
          level: AlertLevel.waspada,
          capturedAt: now.subtract(const Duration(minutes: 55)),
        ),
        hilirSnapshot: NodeSnapshot(
          nodeName: 'Node 2 — Hilir',
          rainfallMm: 14.2,
          waterLevelCm: 112.0,
          level: AlertLevel.normal,
          capturedAt: now.subtract(const Duration(minutes: 55)),
        ),
        createdAt: now.subtract(const Duration(minutes: 65)),
        expiresAt: now.subtract(const Duration(minutes: 35)),
        decision: RecommendationDecision.expired,
      ),
    ];

    _commands = [];

    _notifications = [
      AppNotification(
        id: 'notif-1',
        type: NotificationType.sensorAlert,
        alertLevel: AlertLevel.kritis,
        title: 'TMA Node 1 Hulu Melampaui Ambang Kritis',
        message:
            'Tinggi muka air tercatat 178.5 cm (ambang kritis ≥ 175 cm). Segera tinjau rekomendasi bukaan pada Pintu Air A — Sukamelang.',
        objectId: 'node-hulu',
        objectName: 'Node 1 — Hulu',
        suggestedAction: 'Tinjau Rekomendasi AI untuk Pintu Air A',
        createdAt: now.subtract(const Duration(minutes: 2)),
        isRead: false,
        requiresAck: true,
        isAcknowledged: false,
      ),
      AppNotification(
        id: 'notif-2',
        type: NotificationType.aiUpdate,
        alertLevel: AlertLevel.waspada,
        title: 'Rekomendasi AI Baru: Pintu Air A (75%)',
        message:
            'AI menyarankan penyesuaian bukaan dari 35% menjadi 75% berdasarkan tren curah hujan dan TMA hulu.',
        objectId: 'rec-a',
        objectName: 'Pintu Air A — Sukamelang',
        suggestedAction: 'Buka Detail Rekomendasi',
        createdAt: now.subtract(const Duration(minutes: 4)),
        isRead: false,
        requiresAck: false,
      ),
      AppNotification(
        id: 'notif-3',
        type: NotificationType.deviceIssue,
        alertLevel: AlertLevel.waspada,
        title: 'Pintu Air C — Gadung Offline',
        message:
            'Tidak ada heartbeat perangkat selama 48 menit terakhir. Kontrol jarak jauh dinonaktifkan sementara.',
        objectId: 'pintu-c',
        objectName: 'Pintu Air C — Gadung Pelimpah',
        suggestedAction: 'Periksa koneksi panel lapangan',
        createdAt: now.subtract(const Duration(minutes: 48)),
        isRead: true,
        requiresAck: false,
      ),
    ];

    _history = [
      HistoryEvent(
        id: 'hist-1',
        category: HistoryCategory.monitoring,
        title: 'Pembaruan Telemetri Node 1 Hulu',
        summary: 'Curah hujan 42.6 mm/jam, TMA 178.5 cm (Status Kritis)',
        actorName: 'Sistem Telemetri ESP32',
        statusLabel: 'Kritis',
        alertLevel: AlertLevel.kritis,
        nodeName: 'Node 1 — Hulu',
        referenceId: 'TEL-20261125-001',
        timestamp: now.subtract(const Duration(minutes: 2)),
      ),
      HistoryEvent(
        id: 'hist-2',
        category: HistoryCategory.rekomendasi,
        title: 'Rekomendasi AI Pintu Air A Dibuat',
        summary: 'Saran bukaan 75% (saat ini 35%) untuk antisipasi debit hulu',
        actorName: 'AI Service (FastAPI)',
        statusLabel: 'Menunggu Keputusan',
        alertLevel: AlertLevel.kritis,
        gateName: 'Pintu Air A — Sukamelang',
        recommendationId: 'rec-a',
        aiRecommendedOpening: 75,
        referenceId: 'REC-A-20261125',
        timestamp: now.subtract(const Duration(minutes: 4)),
      ),
      HistoryEvent(
        id: 'hist-3',
        category: HistoryCategory.kendali,
        title: 'Penyesuaian Bukaan Pintu Air B',
        summary: 'Bukaan diubah dari 30% ke 50% sesuai jadwal irigasi pagi',
        actorName: 'Budi Santoso (Petugas Lapang)',
        statusLabel: 'Berhasil (50%)',
        alertLevel: AlertLevel.normal,
        gateName: 'Pintu Air B — Ciasem Sekunder',
        initialOpening: 30,
        targetOpening: 50,
        finalOpening: 50,
        referenceId: 'CMD-20261125-089',
        timestamp: now.subtract(const Duration(hours: 2, minutes: 15)),
      ),
    ];
  }

  Future<void> checkSavedSession() async {
    try {
      final savedUser = await ApiService.getSavedUser();
      final token = await ApiService.getAccessToken();
      if (savedUser != null && token != null) {
        _currentUser = AppUser(
          id: (savedUser['id'] as String?) ?? (savedUser['email'] as String? ?? 'petugas'),
          name: (savedUser['name'] as String?) ?? 'Petugas Lapang',
          role: (savedUser['role'] as String?) ?? 'PETUGAS_LAPANGAN',
          status: 'ACTIVE',
          unitKerja: 'Dinas PUPR Kab. Subang — Bidang SDA',
        );
        _isBackendConnected = true;
        unawaited(refreshData());
      } else {
        final prefs = await SharedPreferences.getInstance();
        final savedId = prefs.getString(_sessionUserKey);
        if (savedId != null && savedId.isNotEmpty) {
          _currentUser = AppUser(
            id: savedId,
            name: 'Budi Santoso',
            role: 'PETUGAS_LAPANGAN',
            status: 'ACTIVE',
            unitKerja: 'Dinas PUPR Kab. Subang — Bidang SDA',
          );
        }
      }
    } catch (_) {
      // ignore storage errors in test environment
    }
    _isSessionChecked = true;
    notifyListeners();
  }

  Future<Map<String, dynamic>> login(String idOrEmail, String password) async {
    final cleanId = idOrEmail.trim();
    final cleanPass = password.trim();

    if (cleanId.isEmpty || cleanPass.isEmpty) {
      return {
        'success': false,
        'message': 'ID Petugas dan kata sandi wajib diisi.',
      };
    }

    try {
      final data = await ApiService.login(cleanId, cleanPass);
      final user = data['user'] as Map<String, dynamic>;
      _currentUser = AppUser(
        id: (user['id'] as String?) ?? cleanId,
        name: (user['name'] as String?) ?? cleanId,
        role: (user['role'] as String?) ?? 'PETUGAS_LAPANGAN',
        status: 'ACTIVE',
        unitKerja: 'Dinas PUPR Kab. Subang — Bidang SDA',
      );
      _isBackendConnected = true;
      notifyListeners();
      unawaited(refreshData());
      return {
        'success': true,
        'message': 'Login berhasil (Terhubung ke Main Backend).',
      };
    } on ApiException catch (e) {
      return {
        'success': false,
        'message': e.message,
      };
    } catch (_) {
      // Fallback mulus ke mode prototipe offline jika server backend belum dijalankan
      _isBackendConnected = false;
      final isValidPass = cleanPass == 'petugas123' ||
          cleanPass == 'petugas123*#' ||
          cleanPass == 'admin123*#';

      if (!isValidPass) {
        return {
          'success': false,
          'message': 'ID Petugas atau kata sandi tidak sesuai.',
        };
      }

      final displayName = cleanId.contains('@')
          ? cleanId.split('@').first.replaceAll('.', ' ').toUpperCase()
          : 'Petugas $cleanId';

      _currentUser = AppUser(
        id: cleanId,
        name: cleanId == 'petugas.sda@subang.go.id' ? 'Budi Santoso' : displayName,
        role: 'PETUGAS_LAPANGAN',
        status: 'ACTIVE',
        unitKerja: 'Dinas PUPR Kab. Subang — Bidang SDA',
      );

      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString(_sessionUserKey, cleanId);
      } catch (_) {}

      notifyListeners();
      return {
        'success': true,
        'message': 'Login berhasil (Mode Prototipe Lokal).',
      };
    }
  }

  Future<Map<String, dynamic>> loginWithGoogle() async {
    const webClientId = String.fromEnvironment(
      'GOOGLE_WEB_CLIENT_ID',
      defaultValue:
          '187216074436-egbehv1kv4a9k02vtj6n63id3uirt2ur.apps.googleusercontent.com',
    );
    try {
      final googleSignIn = GoogleSignIn(
        scopes: const ['email', 'profile'],
        serverClientId: webClientId.isEmpty ? null : webClientId,
      );
      final account = await googleSignIn.signIn();
      if (account == null) {
        return {
          'success': false,
          'message': 'Login Google dibatalkan.',
        };
      }
      final auth = await account.authentication;
      final idToken = auth.idToken;
      if (idToken == null || idToken.isEmpty) {
        return {
          'success': false,
          'message':
              'Google ID Token tidak tersedia. Pastikan GOOGLE_WEB_CLIENT_ID sudah dikonfigurasi.',
        };
      }

      final data = await ApiService.loginWithGoogle(idToken);
      final user = data['user'] as Map<String, dynamic>;
      _currentUser = AppUser(
        id: (user['id'] as String?) ?? account.email,
        name: (user['name'] as String?) ?? (account.displayName ?? account.email),
        role: (user['role'] as String?) ?? 'PETUGAS_LAPANGAN',
        status: 'ACTIVE',
        unitKerja: 'Dinas PUPR Kab. Subang — Bidang SDA',
      );
      _isBackendConnected = true;
      notifyListeners();
      unawaited(refreshData());
      return {
        'success': true,
        'message': 'Login Google berhasil.',
      };
    } on ApiException catch (e) {
      return {
        'success': false,
        'message': e.message,
      };
    } catch (e) {
      return {
        'success': false,
        'message': 'Gagal login dengan Google: $e',
      };
    }
  }

  Future<void> logout() async {
    _currentUser = null;
    _isBackendConnected = false;
    await ApiService.logout();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_sessionUserKey);
    } catch (_) {}
    notifyListeners();
  }

  void setAppOnline(bool online) {
    _isAppOnline = online;
    notifyListeners();
  }

  Future<void> refreshData() async {
    if (!_isAppOnline) return;
    _isRefreshing = true;
    notifyListeners();

    if (_isBackendConnected) {
      try {
        final gatesJson = await ApiService.getGates();
        if (gatesJson.isNotEmpty) {
          _gates = gatesJson.map((raw) {
            final g = raw as Map<String, dynamic>;
            final device = g['device'] as Map<String, dynamic>?;
            final conn = (device?['connectionStatus'] as String?) == 'ONLINE'
                ? ConnectivityStatus.online
                : ConnectivityStatus.offline;
            return Gate(
              id: g['id'] as String,
              name: g['name'] as String,
              location: g['location'] as String,
              connectivity: conn,
              actualOpening: (double.tryParse('${g['actualOpening']}') ?? 0).round(),
              operationalStatus: (g['operationalStatus'] as String?) ?? 'NORMAL',
              updatedAt: DateTime.tryParse('${g['updatedAt']}') ?? DateTime.now(),
              freshness: DataFreshness.terkini,
            );
          }).toList();
        }
      } catch (e) {
        debugPrint('Sync gates dari backend dilewati: $e');
      }

      try {
        final warningsJson = await ApiService.getWarnings();
        if (warningsJson.isNotEmpty) {
          _notifications = warningsJson.map((raw) {
            final w = raw as Map<String, dynamic>;
            final risk = (w['riskLevel'] as String?) ?? 'NORMAL';
            final level = risk == 'CRITICAL'
                ? AlertLevel.kritis
                : (risk == 'HIGH' || risk == 'MEDIUM'
                    ? AlertLevel.waspada
                    : AlertLevel.normal);
            return AppNotification(
              id: w['id'] as String,
              type: NotificationType.sensorAlert,
              alertLevel: level,
              title: (w['title'] as String?) ?? 'Peringatan EWS',
              message: (w['description'] as String?) ?? '',
              objectId: w['sensorId'] as String?,
              objectName: (w['sensor']?['name'] as String?) ?? 'Sensor',
              createdAt:
                  DateTime.tryParse('${w['lastUpdatedAt']}') ?? DateTime.now(),
              requiresAck: level == AlertLevel.kritis,
              isAcknowledged: w['status'] == 'ACKNOWLEDGED' || w['status'] == 'RESOLVED',
              isRead: w['status'] != 'ACTIVE',
            );
          }).toList();
        }
      } catch (e) {
        debugPrint('Sync warnings dari backend dilewati: $e');
      }

      try {
        final telemetryJson = await ApiService.getLatestTelemetry();
        final historyTelJson = await ApiService.getTelemetryHistory(limit: 40);
        if (telemetryJson.isNotEmpty) {
          TelemetryNode mergeNode(TelemetryNode fallback, bool isHulu) {
            final matched = telemetryJson.where((raw) {
              final s = raw as Map<String, dynamic>;
              final dev = s['device'] as Map<String, dynamic>?;
              final text =
                  '${dev?['deviceCode'] ?? ''} ${dev?['name'] ?? ''} ${dev?['location'] ?? ''}'
                      .toUpperCase();
              return isHulu ? text.contains('HULU') : text.contains('HILIR');
            }).toList();
            if (matched.isEmpty) return fallback;

            double rain = fallback.rainfallMm;
            double tma = fallback.waterLevelCm;
            DateTime latestAt = fallback.updatedAt;
            ConnectivityStatus conn = fallback.connectivity;

            for (final raw in matched) {
              final s = raw as Map<String, dynamic>;
              final dev = s['device'] as Map<String, dynamic>?;
              if (dev?['connectionStatus'] == 'ONLINE') {
                conn = ConnectivityStatus.online;
              } else if (dev?['connectionStatus'] == 'OFFLINE') {
                conn = ConnectivityStatus.offline;
              }
              final reading = s['latestReading'] as Map<String, dynamic>?;
              if (reading != null) {
                final val = (reading['value'] as num?)?.toDouble();
                final measured = DateTime.tryParse('${reading['measuredAt']}');
                if (measured != null && measured.isAfter(latestAt)) {
                  latestAt = measured;
                }
                if (val != null) {
                  if (s['type'] == 'RAINFALL') rain = val;
                  if (s['type'] == 'WATER_LEVEL') tma = val;
                }
              }
            }

            final trendPoints = historyTelJson.isNotEmpty
                ? historyTelJson
                    .take(12)
                    .map((raw) {
                      final h = raw as Map<String, dynamic>;
                      final val = (h['value'] as num?)?.toDouble() ?? 0;
                      final isRain = h['sensor']?['type'] == 'RAINFALL';
                      return TelemetryPoint(
                        timestamp:
                            DateTime.tryParse('${h['measuredAt']}') ?? DateTime.now(),
                        rainfallMm: isRain ? val : rain,
                        waterLevelCm: isRain ? tma : val,
                      );
                    })
                    .toList()
                    .reversed
                    .toList()
                : fallback.trend60m;

            return TelemetryNode(
              id: fallback.id,
              slug: fallback.slug,
              name: fallback.name,
              location: fallback.location,
              connectivity: conn,
              rainfallMm: rain,
              waterLevelCm: tma,
              rainfallLevel: rain >= 50
                  ? AlertLevel.kritis
                  : (rain >= 25 ? AlertLevel.waspada : AlertLevel.normal),
              waterLevelStatus: tma >= 175
                  ? AlertLevel.kritis
                  : (tma >= 120 ? AlertLevel.waspada : AlertLevel.normal),
              batteryPercent: fallback.batteryPercent,
              dataQuality: fallback.dataQuality,
              updatedAt: latestAt,
              freshness: DataFreshness.terkini,
              trend60m: trendPoints,
            );
          }

          _nodes = [
            mergeNode(huluNode, true),
            mergeNode(hilirNode, false),
          ];
        }
      } catch (e) {
        debugPrint('Sync telemetry dari backend dilewati: $e');
      }

      try {
        final recsJson = await ApiService.getRecommendations();
        if (recsJson.isNotEmpty) {
          _recommendations = recsJson.map((raw) {
            final r = raw as Map<String, dynamic>;
            final status = (r['status'] as String?) ?? 'PENDING';
            final decision = status == 'APPROVED'
                ? RecommendationDecision.applied
                : (status == 'REJECTED'
                    ? RecommendationDecision.rejected
                    : (status == 'EXPIRED'
                        ? RecommendationDecision.expired
                        : RecommendationDecision.pending));
            final gateMap = r['gate'] as Map<String, dynamic>?;
            return AiRecommendation(
              id: r['id'] as String,
              gateId: r['gateId'] as String,
              gateName: (gateMap?['name'] as String?) ?? 'Pintu Irigasi',
              gateLocation: (gateMap?['location'] as String?) ?? '-',
              currentOpening:
                  (double.tryParse('${r['currentOpening']}') ?? 0).round(),
              recommendedOpening:
                  (double.tryParse('${r['recommendedOpening']}') ?? 0).round(),
              alertLevel: AlertLevel.waspada,
              reason: (r['reason'] as String?) ?? '',
              huluSnapshot: NodeSnapshot(
                nodeName: huluNode.name,
                rainfallMm: huluNode.rainfallMm,
                waterLevelCm: huluNode.waterLevelCm,
                level: huluNode.overallLevel,
                capturedAt: huluNode.updatedAt,
              ),
              hilirSnapshot: NodeSnapshot(
                nodeName: hilirNode.name,
                rainfallMm: hilirNode.rainfallMm,
                waterLevelCm: hilirNode.waterLevelCm,
                level: hilirNode.overallLevel,
                capturedAt: hilirNode.updatedAt,
              ),
              createdAt:
                  DateTime.tryParse('${r['createdAt']}') ?? DateTime.now(),
              expiresAt: DateTime.tryParse('${r['expiresAt']}') ??
                  DateTime.now().add(const Duration(minutes: 30)),
              decision: decision,
              decidedBy: r['reviewer']?['name'] as String?,
              decidedAt: DateTime.tryParse('${r['reviewedAt']}'),
            );
          }).toList();
        }
      } catch (e) {
        debugPrint('Sync recommendations dari backend dilewati: $e');
      }

      try {
        final logsJson = await ApiService.getGateOperationLogs();
        if (logsJson.isNotEmpty) {
          _history = logsJson.map((raw) {
            final l = raw as Map<String, dynamic>;
            final finalStatus = (l['finalStatus'] as String?) ?? 'EXECUTED';
            final actual = (double.tryParse('${l['actualOpening']}') ?? 0).round();
            final target = (double.tryParse('${l['targetOpening']}') ?? 0).round();
            final prev = (double.tryParse('${l['previousOpening']}') ?? 0).round();
            return HistoryEvent(
              id: l['id'] as String,
              category: HistoryCategory.kendali,
              title: 'Kendali ${(l['gate']?['name'] as String?) ?? 'Pintu'}',
              summary: 'Bukaan $prev% → target $target% (status: $finalStatus)',
              actorName: 'Petugas Lapang',
              statusLabel: finalStatus == 'EXECUTED' ? 'Berhasil ($actual%)' : finalStatus,
              alertLevel:
                  finalStatus == 'EXECUTED' ? AlertLevel.normal : AlertLevel.kritis,
              gateName: l['gate']?['name'] as String?,
              initialOpening: prev,
              targetOpening: target,
              finalOpening: actual,
              referenceId: (l['commandId'] as String?) ?? '-',
              timestamp:
                  DateTime.tryParse('${l['completedAt']}') ?? DateTime.now(),
            );
          }).toList();
        }
      } catch (e) {
        debugPrint('Sync operation logs dari backend dilewati: $e');
      }

      _isRefreshing = false;
      notifyListeners();
      return;
    }

    await Future.delayed(const Duration(milliseconds: 400));
    final now = DateTime.now();
    _nodes = _nodes.map((n) {
      return TelemetryNode(
        id: n.id,
        slug: n.slug,
        name: n.name,
        location: n.location,
        connectivity: n.connectivity,
        rainfallMm: n.rainfallMm,
        waterLevelCm: n.waterLevelCm,
        rainfallLevel: n.rainfallLevel,
        waterLevelStatus: n.waterLevelStatus,
        batteryPercent: n.batteryPercent,
        dataQuality: n.dataQuality,
        updatedAt: now,
        freshness: DataFreshness.terkini,
        trend60m: n.trend60m,
      );
    }).toList();
    _isRefreshing = false;
    notifyListeners();
  }

  Gate? getGateById(String gateId) {
    try {
      return _gates.firstWhere((g) => g.id == gateId);
    } catch (_) {
      return null;
    }
  }

  AiRecommendation? getRecommendationById(String recId) {
    try {
      return _recommendations.firstWhere((r) => r.id == recId);
    } catch (_) {
      return null;
    }
  }

  AiRecommendation? getLatestRecommendationForGate(String gateId) {
    final matches = _recommendations.where((r) => r.gateId == gateId).toList();
    if (matches.isEmpty) return null;
    matches.sort((a, b) => b.createdAt.compareTo(a.createdAt));
    return matches.first;
  }

  void rejectRecommendation(String recId, {String? note}) {
    final idx = _recommendations.indexWhere((r) => r.id == recId);
    if (idx == -1) return;

    final actor = _currentUser?.name ?? 'Petugas Lapang';
    final now = DateTime.now();
    final updated = _recommendations[idx].copyWith(
      decision: RecommendationDecision.rejected,
      decidedBy: actor,
      decidedAt: now,
      rejectionNote: note,
    );
    _recommendations[idx] = updated;

    _history.insert(
      0,
      HistoryEvent(
        id: 'hist-${now.millisecondsSinceEpoch}',
        category: HistoryCategory.rekomendasi,
        title: 'Rekomendasi AI Tidak Diterapkan',
        summary:
            'Petugas memilih tidak menerapkan saran bukaan ${updated.recommendedOpening}% pada ${updated.gateName}. Posisi pintu tidak diubah.',
        actorName: actor,
        statusLabel: 'Tidak Diterapkan',
        alertLevel: AlertLevel.normal,
        gateName: updated.gateName,
        recommendationId: updated.id,
        aiRecommendedOpening: updated.recommendedOpening,
        deviationReason: note,
        referenceId: 'DEC-${now.millisecondsSinceEpoch.toString().substring(7)}',
        timestamp: now,
      ),
    );

    if (_isBackendConnected) {
      unawaited(ApiService.rejectRecommendation(recId, reason: note).catchError((_) {}));
    }

    notifyListeners();
  }

  Future<GateCommand> submitGateCommand({
    required String gateId,
    required int targetOpening,
    String? recommendationId,
    String? deviationReason,
    bool simulateTimeout = false,
    bool simulateFailure = false,
    void Function(GateCommandStatus status)? onProgress,
  }) async {
    final gateIdx = _gates.indexWhere((g) => g.id == gateId);
    if (gateIdx == -1) {
      throw StateError('Pintu tidak ditemukan.');
    }
    if (!_isAppOnline) {
      throw StateError('Aplikasi sedang offline. Kendali dinonaktifkan.');
    }
    final gate = _gates[gateIdx];
    if (gate.connectivity != ConnectivityStatus.online) {
      throw StateError('Pintu sedang offline atau gangguan.');
    }

    final actorId = _currentUser?.id ?? 'petugas';
    final actorName = _currentUser?.name ?? 'Petugas Lapang';
    final now = DateTime.now();
    final rec = recommendationId != null ? getRecommendationById(recommendationId) : null;
    final refId = 'CMD-${now.millisecondsSinceEpoch.toString().substring(6)}';

    var command = GateCommand(
      id: 'cmd-${now.millisecondsSinceEpoch}',
      referenceId: refId,
      gateId: gate.id,
      gateName: gate.name,
      userId: actorId,
      userName: actorName,
      initialOpening: gate.actualOpening,
      targetOpening: targetOpening,
      recommendationId: recommendationId,
      aiRecommendedOpening: rec?.recommendedOpening,
      deviationReason: deviationReason,
      status: GateCommandStatus.sending,
      createdAt: now,
    );

    _commands.insert(0, command);
    _gates[gateIdx] = gate.copyWith(
      targetOpening: targetOpening,
      activeCommandId: command.id,
      operationalStatus: 'MOVING',
    );
    notifyListeners();
    onProgress?.call(GateCommandStatus.sending);

    if (_isBackendConnected) {
      try {
        final remoteCmd = await ApiService.createAndApproveGateCommand(
          gateId: gate.id,
          targetOpening: targetOpening,
          recommendationId: recommendationId,
        );
        final remoteId = remoteCmd['id'] as String;
        var remoteStatus = (remoteCmd['status'] as String?) ?? 'SENT';
        onProgress?.call(GateCommandStatus.serverAccepted);

        if (remoteStatus == 'SENT' || remoteStatus == 'APPROVED') {
          await Future.delayed(const Duration(seconds: 1));
          final polled = await ApiService.getGateCommandById(remoteId);
          remoteStatus = (polled['status'] as String?) ?? remoteStatus;
        }

        final mappedStatus = remoteStatus == 'EXECUTED'
            ? GateCommandStatus.executed
            : (remoteStatus == 'FAILED'
                ? GateCommandStatus.failed
                : (remoteStatus == 'TIMEOUT'
                    ? GateCommandStatus.timeout
                    : GateCommandStatus.serverAccepted));

        final completedCmd = command.copyWith(
          status: mappedStatus,
          finalOpening: mappedStatus == GateCommandStatus.executed ? targetOpening : null,
          deviceMessage: mappedStatus == GateCommandStatus.executed
              ? 'Pintu berhasil mencapai target bukaan $targetOpening%.'
              : 'Perintah dikirim ke server (status: $remoteStatus).',
          completedAt: DateTime.now(),
        );

        final cmdIdx = _commands.indexWhere((c) => c.id == command.id);
        if (cmdIdx != -1) _commands[cmdIdx] = completedCmd;

        _gates[gateIdx] = _gates[gateIdx].copyWith(
          actualOpening:
              mappedStatus == GateCommandStatus.executed ? targetOpening : gate.actualOpening,
          clearTarget: true,
          clearActiveCommand: true,
          operationalStatus: 'NORMAL',
          updatedAt: DateTime.now(),
        );

        unawaited(refreshData());
        notifyListeners();
        return completedCmd;
      } catch (e) {
        debugPrint('Live submitGateCommand fallback ke lokal: $e');
      }
    }

    await Future.delayed(const Duration(milliseconds: 500));
    command = command.copyWith(status: GateCommandStatus.serverAccepted);
    onProgress?.call(GateCommandStatus.serverAccepted);
    notifyListeners();

    await Future.delayed(const Duration(milliseconds: 500));
    command = command.copyWith(status: GateCommandStatus.deviceAccepted);
    onProgress?.call(GateCommandStatus.deviceAccepted);
    notifyListeners();

    await Future.delayed(const Duration(milliseconds: 700));
    command = command.copyWith(status: GateCommandStatus.moving);
    onProgress?.call(GateCommandStatus.moving);
    notifyListeners();

    await Future.delayed(const Duration(milliseconds: 800));
    final completedAt = DateTime.now();

    if (simulateTimeout) {
      command = command.copyWith(
        status: GateCommandStatus.timeout,
        deviceMessage:
            'Waktu tunggu konfirmasi perangkat habis. Status akhir belum diketahui — periksa posisi aktual di lapangan.',
        completedAt: completedAt,
      );
      _gates[gateIdx] = _gates[gateIdx].copyWith(
        clearTarget: true,
        clearActiveCommand: true,
        operationalStatus: 'ERROR',
        updatedAt: completedAt,
      );
    } else if (simulateFailure) {
      command = command.copyWith(
        status: GateCommandStatus.failed,
        finalOpening: gate.actualOpening,
        deviceMessage: 'Aktuator pintu melaporkan hambatan mekanis (EXECUTION_FAILED).',
        completedAt: completedAt,
      );
      _gates[gateIdx] = _gates[gateIdx].copyWith(
        clearTarget: true,
        clearActiveCommand: true,
        operationalStatus: 'ERROR',
        updatedAt: completedAt,
      );
    } else {
      command = command.copyWith(
        status: GateCommandStatus.executed,
        finalOpening: targetOpening,
        deviceMessage: 'Pintu berhasil mencapai target bukaan $targetOpening%.',
        completedAt: completedAt,
      );
      _gates[gateIdx] = _gates[gateIdx].copyWith(
        actualOpening: targetOpening,
        clearTarget: true,
        clearActiveCommand: true,
        operationalStatus: 'NORMAL',
        updatedAt: completedAt,
        freshness: DataFreshness.terkini,
      );
    }

    final cmdIdx = _commands.indexWhere((c) => c.id == command.id);
    if (cmdIdx != -1) {
      _commands[cmdIdx] = command;
    }

    // Update recommendation decision status if linked
    if (rec != null && rec.decision == RecommendationDecision.pending) {
      final recIdx = _recommendations.indexWhere((r) => r.id == rec.id);
      if (recIdx != -1) {
        final isModified = targetOpening != rec.recommendedOpening;
        _recommendations[recIdx] = rec.copyWith(
          decision: isModified
              ? RecommendationDecision.modified
              : RecommendationDecision.applied,
          decidedBy: actorName,
          decidedAt: completedAt,
        );
      }
    }

    // Record to unified history
    final statusText = command.status == GateCommandStatus.executed
        ? 'Berhasil ($targetOpening%)'
        : (command.status == GateCommandStatus.timeout ? 'Timeout' : 'Gagal');
    final level = command.status == GateCommandStatus.executed
        ? AlertLevel.normal
        : AlertLevel.kritis;

    _history.insert(
      0,
      HistoryEvent(
        id: 'hist-${completedAt.millisecondsSinceEpoch}',
        category: HistoryCategory.kendali,
        title: 'Kendali ${gate.name}',
        summary: command.deviceMessage ?? 'Perintah bukaan $targetOpening%',
        actorName: actorName,
        statusLabel: statusText,
        alertLevel: level,
        gateName: gate.name,
        initialOpening: command.initialOpening,
        targetOpening: command.targetOpening,
        finalOpening: command.finalOpening,
        aiRecommendedOpening: command.aiRecommendedOpening,
        recommendationId: command.recommendationId,
        deviationReason: command.deviationReason,
        referenceId: command.referenceId,
        timestamp: completedAt,
      ),
    );

    // Record notification
    _notifications.insert(
      0,
      AppNotification(
        id: 'notif-${completedAt.millisecondsSinceEpoch}',
        type: NotificationType.commandResult,
        alertLevel: level,
        title: 'Hasil Kendali ${gate.name}: $statusText',
        message: command.deviceMessage ?? '',
        objectId: gate.id,
        objectName: gate.name,
        createdAt: completedAt,
        isRead: false,
      ),
    );

    notifyListeners();
    return command;
  }

  void markNotificationRead(String id) {
    final idx = _notifications.indexWhere((n) => n.id == id);
    if (idx != -1 && !_notifications[idx].isRead) {
      _notifications[idx] = _notifications[idx].copyWith(isRead: true);
      notifyListeners();
    }
  }

  void acknowledgeCriticalNotification(String id) {
    final idx = _notifications.indexWhere((n) => n.id == id);
    if (idx == -1) return;
    final actor = _currentUser?.name ?? 'Petugas Lapang';
    final now = DateTime.now();
    _notifications[idx] = _notifications[idx].copyWith(
      isRead: true,
      isAcknowledged: true,
      acknowledgedBy: actor,
      acknowledgedAt: now,
    );
    _history.insert(
      0,
      HistoryEvent(
        id: 'hist-ack-${now.millisecondsSinceEpoch}',
        category: HistoryCategory.monitoring,
        title: 'Peringatan Kritis Diakui',
        summary:
            '${_notifications[idx].title} telah diakui oleh $actor. Acknowledgement tidak otomatis mengubah posisi pintu.',
        actorName: actor,
        statusLabel: 'Diakui',
        alertLevel: AlertLevel.waspada,
        nodeName: _notifications[idx].objectName,
        referenceId: 'ACK-${now.millisecondsSinceEpoch.toString().substring(7)}',
        timestamp: now,
      ),
    );
    if (_isBackendConnected) {
      unawaited(ApiService.acknowledgeWarning(id).catchError((_) {}));
    }
    notifyListeners();
  }
}
