import axios from 'axios';
import { authRepository, AuthRepository } from './auth.repository.js';
import {
  AcceptInvitationInput,
  ChangePasswordInput,
  GoogleAuthInput,
  LoginInput,
} from './auth.schema.js';
import { PasswordUtil } from '../../core/utils/password.util.js';
import { TokenUtil } from '../../core/utils/token.util.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../../core/errors/app-error.js';
import { logger } from '../../core/logger/logger.js';
import { prisma } from '../../core/database/prisma.client.js';
import { env } from '../../config/env.js';
import { auditLogService } from '../audit-logs/audit-log.service.js';

export class AuthService {
  constructor(private readonly repo: AuthRepository = authRepository) {}

  /**
   * Local Email/Password Login
   */
  async login(
    input: LoginInput,
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const user = await this.repo.findUserWithAuth(input.email, 'LOCAL');

    if (!user) {
      throw new UnauthorizedError('Email atau password tidak sesuai');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedError('Akun pengguna telah dinonaktifkan');
    }

    const localAccount = user.authAccounts[0];
    if (!localAccount || !localAccount.passwordHash) {
      throw new UnauthorizedError(
        'Akun ini tidak memiliki login password lokal. Silakan gunakan metode login yang sesuai.'
      );
    }

    const isPasswordValid = await PasswordUtil.verify(
      localAccount.passwordHash,
      input.password
    );

    if (!isPasswordValid) {
      throw new UnauthorizedError('Email atau password tidak sesuai');
    }

    // Refresh token expiry (7 days)
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const rawRefreshToken = TokenUtil.generateRefreshToken();
    const refreshTokenHash = TokenUtil.hashToken(rawRefreshToken);

    const session = await this.repo.createSession({
      userId: user.id,
      refreshTokenHash,
      expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const accessToken = TokenUtil.generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      sessionId: session.id,
    });

    logger.info({ userId: user.id, email: user.email }, 'User logged in successfully');

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }

  /**
   * Refresh Token Rotation
   */
  async refreshToken(
    rawRefreshToken: string,
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const tokenHash = TokenUtil.hashToken(rawRefreshToken);
    const existingSession = await this.repo.findSessionByHash(tokenHash);

    if (!existingSession) {
      throw new UnauthorizedError('Sesi tidak valid atau telah dicabut');
    }

    if (existingSession.expiresAt < new Date()) {
      await this.repo.revokeSession(existingSession.id);
      throw new UnauthorizedError('Sesi telah kedaluwarsa, silakan login kembali');
    }

    const user = existingSession.user;
    if (user.status !== 'ACTIVE') {
      await this.repo.revokeAllUserSessions(user.id);
      throw new UnauthorizedError('Akun pengguna telah dinonaktifkan');
    }

    // 1. Invalidate/revoke the old session (Rotation)
    await this.repo.revokeSession(existingSession.id);

    // 2. Issue a new refresh token and session
    const newRawRefreshToken = TokenUtil.generateRefreshToken();
    const newRefreshTokenHash = TokenUtil.hashToken(newRawRefreshToken);

    const newExpiresAt = new Date();
    newExpiresAt.setDate(newExpiresAt.getDate() + 7);

    const newSession = await this.repo.createSession({
      userId: user.id,
      refreshTokenHash: newRefreshTokenHash,
      expiresAt: newExpiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    // 3. Issue a new access token
    const newAccessToken = TokenUtil.generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      sessionId: newSession.id,
    });

    return {
      accessToken: newAccessToken,
      refreshToken: newRawRefreshToken,
    };
  }

  /**
   * Logout Active Session
   */
  async logout(sessionId?: string) {
    if (sessionId) {
      await this.repo.revokeSession(sessionId);
    }
    return { success: true };
  }

  /**
   * Change Password
   */
  async changePassword(userId: string, input: ChangePasswordInput) {
    const userAccount = await prisma.authAccount.findFirst({
      where: { userId, provider: 'LOCAL' },
    });

    if (!userAccount || !userAccount.passwordHash) {
      throw new BadRequestError('Akun ini tidak memiliki password lokal');
    }

    const isMatch = await PasswordUtil.verify(userAccount.passwordHash, input.oldPassword);
    if (!isMatch) {
      throw new BadRequestError('Password lama tidak sesuai');
    }

    const newHash = await PasswordUtil.hash(input.newPassword);
    await this.repo.updatePasswordHash(userId, newHash);

    // Revoke all sessions to enforce re-login with new password
    await this.repo.revokeAllUserSessions(userId);

    logger.info({ userId }, 'Password updated successfully and all active sessions revoked');
    return { success: true };
  }

  async acceptInvitation(
    input: AcceptInvitationInput,
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const tokenHash = TokenUtil.hashToken(input.token);
    const invitation = await prisma.invitation.findFirst({
      where: {
        tokenHash,
        acceptedAt: null,
      },
    });

    if (!invitation) {
      throw new NotFoundError('Undangan tidak valid atau sudah digunakan', 'INVALID_INVITATION');
    }

    if (invitation.expiresAt < new Date()) {
      throw new BadRequestError('Token undangan telah kedaluwarsa', 'INVITATION_EXPIRED');
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: invitation.email },
    });
    if (existingUser) {
      throw new ConflictError('Email sudah terdaftar');
    }

    const passwordHash = await PasswordUtil.hash(input.password);
    const now = new Date();

    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          name: invitation.name,
          email: invitation.email,
          role: invitation.role,
          status: 'ACTIVE',
        },
      });
      await tx.authAccount.create({
        data: {
          userId: createdUser.id,
          provider: 'LOCAL',
          providerUserId: createdUser.email,
          passwordHash,
        },
      });
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: now },
      });
      return createdUser;
    });

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    const rawRefreshToken = TokenUtil.generateRefreshToken();
    const session = await this.repo.createSession({
      userId: user.id,
      refreshTokenHash: TokenUtil.hashToken(rawRefreshToken),
      expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const accessToken = TokenUtil.generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      sessionId: session.id,
    });

    await auditLogService.log({
      userId: user.id,
      action: 'INVITATION_ACCEPTED',
      resourceType: 'invitations',
      resourceId: invitation.id,
      newValues: { email: user.email, role: user.role },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }

  private async verifyGoogleIdToken(idToken: string): Promise<{ sub: string; email: string }> {
    try {
      const res = await axios.get<{
        sub?: string;
        email?: string;
        email_verified?: string;
        aud?: string;
      }>('https://oauth2.googleapis.com/tokeninfo', {
        params: { id_token: idToken },
        timeout: 5000,
      });

      const { sub, email, email_verified, aud } = res.data;
      if (!sub || !email || email_verified !== 'true') {
        throw new UnauthorizedError('Token Google tidak valid atau email belum terverifikasi');
      }
      if (env.GOOGLE_CLIENT_ID && aud !== env.GOOGLE_CLIENT_ID) {
        throw new UnauthorizedError('Google Client ID (aud) tidak sesuai');
      }
      return { sub, email: email.toLowerCase() };
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      throw new UnauthorizedError('Verifikasi Google ID Token gagal');
    }
  }

  async googleLogin(
    input: GoogleAuthInput,
    meta: { ipAddress?: string | null; userAgent?: string | null }
  ) {
    const { sub, email } = await this.verifyGoogleIdToken(input.idToken);

    const linkedAccount = await prisma.authAccount.findUnique({
      where: {
        provider_providerUserId: {
          provider: 'GOOGLE',
          providerUserId: sub,
        },
      },
      include: { user: true },
    });

    const user =
      linkedAccount?.user ??
      (await prisma.user.findUnique({
        where: { email },
      }));

    if (!user) {
      throw new UnauthorizedError(
        'Email Google belum terdaftar. Pendaftaran publik tidak diizinkan.'
      );
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedError('Akun pengguna telah dinonaktifkan');
    }

    if (!linkedAccount) {
      await prisma.authAccount.create({
        data: {
          userId: user.id,
          provider: 'GOOGLE',
          providerUserId: sub,
        },
      });
    }

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    const rawRefreshToken = TokenUtil.generateRefreshToken();
    const session = await this.repo.createSession({
      userId: user.id,
      refreshTokenHash: TokenUtil.hashToken(rawRefreshToken),
      expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    const accessToken = TokenUtil.generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      sessionId: session.id,
    });

    await auditLogService.log({
      userId: user.id,
      action: 'AUTH_GOOGLE_LOGIN',
      resourceType: 'sessions',
      resourceId: session.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }

  async linkGoogleAccount(userId: string, input: GoogleAuthInput) {
    const { sub, email } = await this.verifyGoogleIdToken(input.idToken);

    const existingGoogle = await prisma.authAccount.findUnique({
      where: {
        provider_providerUserId: {
          provider: 'GOOGLE',
          providerUserId: sub,
        },
      },
    });

    if (existingGoogle && existingGoogle.userId !== userId) {
      throw new ConflictError(
        'Akun Google ini sudah terhubung ke pengguna lain',
        'GOOGLE_ALREADY_LINKED'
      );
    }

    if (!existingGoogle) {
      await prisma.authAccount.create({
        data: {
          userId,
          provider: 'GOOGLE',
          providerUserId: sub,
        },
      });

      await auditLogService.log({
        userId,
        action: 'AUTH_GOOGLE_LINKED',
        resourceType: 'auth_accounts',
        newValues: { googleEmail: email },
      });
    }

    return { linked: true, googleEmail: email };
  }
}

export const authService = new AuthService();
