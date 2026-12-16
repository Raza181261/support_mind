import { combineReducers, configureStore } from '@reduxjs/toolkit';
import authReducer from '@/features/auth/authSlice';
import conversationsReducer from '@/features/conversations/conversationsSlice';
import knowledgeReducer from '@/features/knowledge/knowledgeSlice';
import ticketsReducer from '@/features/tickets/ticketsSlice';
import widgetReducer from '@/features/widget/widgetSlice';

const rootReducer = combineReducers({
  auth: authReducer,
  conversations: conversationsReducer,
  knowledge: knowledgeReducer,
  tickets: ticketsReducer,
  widget: widgetReducer,
});

export type RootState = ReturnType<typeof rootReducer>;

// A function, so every test (and every browser tab) gets its own fresh store
export const makeStore = (preloadedState?: Partial<RootState>) =>
  configureStore({ reducer: rootReducer, preloadedState });

export type AppStore = ReturnType<typeof makeStore>;
export type AppDispatch = AppStore['dispatch'];