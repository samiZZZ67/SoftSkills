import express from 'express';
import {
  getAuthStatusForRequest,
  loginWithMasterCredentials,
} from '../services/authService.js';

export const authRouter = express.Router();

authRouter.get('/status', async (req, res, next) => {
  try {
    const status = await getAuthStatusForRequest(req);
    res.json(status);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const username =
      typeof req.body?.username === 'string' ? req.body.username : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    const result = await loginWithMasterCredentials(username, password);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      token: result.token,
      username: result.username,
      authRequired: true,
      authConfigured: true,
      authenticated: true,
      createdInitial: result.createdInitial,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (_req, res) => {
  res.json({ ok: true });
});
