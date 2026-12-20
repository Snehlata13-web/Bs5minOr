// AWS Lambda entry point: the same Express app, behind API Gateway (HTTP API).
import serverless from 'serverless-http';
import { app } from './app.js';

export const handler = serverless(app);
