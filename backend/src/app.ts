import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import healthRoutes from './features/health/health.routes';
import authRoutes from './features/auth/auth.routes';
import tenantsRoutes from './features/tenants/tenants.routes';
import usersRoutes from './features/users/users.routes';
import widgetRoutes from './features/widget/widget.routes';
import conversationsRoutes from './features/conversations/conversations.routes';
import knowledgeRoutes from './features/knowledge/knowledge.routes';
import { errorHandler } from './shared/middleware/errorHandler';

import ticketsRoutes from './features/tickets/tickets.routes';
import aiSettingsRoutes from './features/aiSettings/aiSettings.routes';

import googleRoutes from './features/oauth/oauth.routes';
import accountRoutes from './features/oauth/account.routes';

import { configureProxy } from './config/proxy';


const app = express();
configureProxy(app);

app.use(helmet());
app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/tenant', tenantsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/widget', widgetRoutes);
app.use('/api/conversations', conversationsRoutes);
app.use('/api/knowledge', knowledgeRoutes);

app.use('/api/tickets', ticketsRoutes);
app.use('/api/ai', aiSettingsRoutes);

app.use('/api/auth', googleRoutes);
app.use('/api/account', accountRoutes);


app.use(errorHandler);

export default app;