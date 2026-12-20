// Express API used by the app. The same app runs on a laptop (server.js) and on AWS Lambda (lambda.js).
import express from 'express';
import * as family from './family.js';

export const app = express();

app.use(express.json({ limit: '200kb' }));
app.use((req, res, next) => {
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const required = (body, fields) => {
  const missing = fields.filter((field) => body?.[field] === undefined);
  if (missing.length) {
    const error = new Error(`bad request: missing ${missing.join(', ')}`);
    error.status = 400;
    throw error;
  }
};

app.get(['/', '/status'], (req, res) => res.json(family.status()));

app.post('/start', async (req, res) => {
  required(req.body, ['userId', 'profile', 'now']);
  res.json(await family.startAlarm(req.body));
});

app.post('/talk', async (req, res) => {
  required(req.body, ['userId', 'profile', 'context', 'state', 'now']);
  res.json(await family.talk(req.body));
});

app.get('/history', async (req, res) => res.json(await family.history(String(req.query.userId || ''))));

app.use((req, res) => res.status(404).json({ error: 'not found' }));

// Express 5 forwards errors from async handlers here.
app.use((error, req, res, _next) => {
  const status = error.status || (error.type === 'entity.parse.failed' ? 400 : 500);
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? 'internal error' : error.message });
});
