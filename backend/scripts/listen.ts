import { io } from 'socket.io-client';

const token = process.env.TOKEN;
const conversationId = process.env.CONVERSATION_ID;
if (!token) throw new Error('Set TOKEN=...');

const socket = io('http://localhost:5000', { auth: { token } });

socket.on('connect', async () => {
  console.log('connected');
  if (conversationId) {
    console.log('join:', await socket.emitWithAck('conversation:join', { conversationId }));
  }
});
socket.on('connect_error', (error) => console.log('connect_error:', error.message));

for (const event of ['conversation:new', 'conversation:updated', 'message:new', 'typing', 'auth:expired']) {
  socket.on(event, (data) => console.log(event, JSON.stringify(data)));
}
