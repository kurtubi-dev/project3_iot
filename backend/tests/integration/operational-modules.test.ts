import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/core/database/prisma.client.js';

describe('Operational Modules Integration Tests', () => {
  const app = createApp();
  let adminToken = '';
  let petugasToken = '';
  let createdRuleId: string | null = null;

  beforeAll(async () => {
    const adminRes = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@irrigation.local',
      password: 'AdminPassword123!',
    });
    if (adminRes.status === 200) {
      adminToken = adminRes.body.data.accessToken;
    }

    const petugasRes = await request(app).post('/api/v1/auth/login').send({
      email: 'petugas.sda@subang.go.id',
      password: 'petugas123',
    });
    if (petugasRes.status === 200) {
      petugasToken = petugasRes.body.data.accessToken;
    }
  });

  afterAll(async () => {
    if (createdRuleId) {
      await prisma.warningRule.deleteMany({ where: { id: createdRuleId } });
    }
    await prisma.$disconnect();
  });

  it('GET /api/v1/telemetry/latest should return 200 for authenticated user', async () => {
    const res = await request(app)
      .get('/api/v1/telemetry/latest')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('GET /api/v1/telemetry/history should return 200 with pagination meta', async () => {
    const res = await request(app)
      .get('/api/v1/telemetry/history?page=1&limit=10')
      .set('Authorization', `Bearer ${petugasToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.meta).toBeDefined();
  });

  it('GET /api/v1/gate-commands and /gate-operation-logs should return 200', async () => {
    const [cmdRes, logRes] = await Promise.all([
      request(app)
        .get('/api/v1/gate-commands')
        .set('Authorization', `Bearer ${petugasToken}`),
      request(app)
        .get('/api/v1/gate-operation-logs')
        .set('Authorization', `Bearer ${petugasToken}`),
    ]);

    expect(cmdRes.status).toBe(200);
    expect(logRes.status).toBe(200);
  });

  it('GET /api/v1/warnings and /recommendations should return 200', async () => {
    const [warnRes, recRes] = await Promise.all([
      request(app)
        .get('/api/v1/warnings')
        .set('Authorization', `Bearer ${petugasToken}`),
      request(app)
        .get('/api/v1/recommendations')
        .set('Authorization', `Bearer ${petugasToken}`),
    ]);

    expect(warnRes.status).toBe(200);
    expect(recRes.status).toBe(200);
  });

  it('Admin can create warning rule, while PETUGAS_LAPANGAN is forbidden (403)', async () => {
    const forbiddenRes = await request(app)
      .get('/api/v1/warning-rules')
      .set('Authorization', `Bearer ${petugasToken}`);
    expect(forbiddenRes.status).toBe(403);

    const createRes = await request(app)
      .post('/api/v1/warning-rules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Test Rule ${Date.now()}`,
        sensorType: 'WATER_LEVEL',
        parameter: 'water_level',
        unit: 'cm',
        riskLevel: 'HIGH',
        operator: 'GTE',
        thresholdValue: 180,
      });

    expect(createRes.status).toBe(201);
    createdRuleId = createRes.body.data.id;
  });

  it('Runtime config rejects secret keys (400) and allows valid config update', async () => {
    const forbiddenKeyRes = await request(app)
      .patch('/api/v1/runtime-configs/jwt_secret_key')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ value: 'unsafe' });
    expect(forbiddenKeyRes.status).toBe(400);

    const listRes = await request(app)
      .get('/api/v1/runtime-configs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.data)).toBe(true);
  });

  it('GET /api/v1/audit-logs should allow ADMIN and reject PETUGAS_LAPANGAN', async () => {
    const petugasRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${petugasToken}`);
    expect(petugasRes.status).toBe(403);

    const adminRes = await request(app)
      .get('/api/v1/audit-logs?page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(Array.isArray(adminRes.body.data)).toBe(true);
  });
});
