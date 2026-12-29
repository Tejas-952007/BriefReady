import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

describe('GET /api/health', () => {
  it('returns valid health status and database state', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');

    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('status');
    expect(res.body).toHaveProperty('database');
    if (res.status === 200) {
      expect(res.body).toEqual({ status: 'ok', database: 'connected' });
    } else {
      expect(res.body).toEqual({ status: 'degraded', database: 'disconnected' });
    }
  });
});
