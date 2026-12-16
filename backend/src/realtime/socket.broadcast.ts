// import type { Server } from 'socket.io';
// import { events } from '../shared/events/events';
// import { conversationRoom, staffRoom } from './rooms';

// // Listens to app announcements and pushes them to the right rooms.
// // Chaining .to(a).to(b) sends once per connection, even if it is in both rooms.
// export function registerBroadcasts(io: Server): () => void {
//   const stops = [
//     events.on('conversation.created', ({ tenantId, conversation }) => {
//       io.to(staffRoom(tenantId)).emit('conversation:new', conversation);
//     }),

//     events.on('conversation.updated', ({ tenantId, conversation }) => {
//       io.to(staffRoom(tenantId))
//         .to(conversationRoom(conversation.id))
//         .emit('conversation:updated', conversation);
//     }),

//     events.on('message.created', ({ tenantId, message }) => {
//       io.to(staffRoom(tenantId))
//         .to(conversationRoom(message.conversationId))
//         .emit('message:new', message);
//     }),

//     // Tickets are for staff only
//     events.on('ticket.created', ({ tenantId, ticket }) => {
//       io.to(staffRoom(tenantId)).emit('ticket:new', ticket);
//     }),
//     events.on('ticket.updated', ({ tenantId, ticket }) => {
//       io.to(staffRoom(tenantId)).emit('ticket:updated', ticket);
//     }),

//     // "The assistant is writing a reply": only the people in that conversation hear it
//     events.on('assistant.working', ({ conversationId, working }) => {
//       io.to(conversationRoom(conversationId)).emit('assistant:working', { conversationId, working });
//     }),
//   ];

//   return () => stops.forEach((stop) => stop());
// }



import { events } from '../shared/events/events';
import { conversationRoom, staffRoom } from './rooms';

// What we need from "something that can send to rooms". The Socket.io server has it, and so does the
// Redis emitter that the separate worker process uses.
type Room = { to(room: string): Room; emit(event: string, ...args: any[]): unknown };
export type RoomSender = { to(room: string): Room };

// Listens to app announcements and pushes them to the right rooms.
// Chaining .to(a).to(b) sends once per connection, even if it is in both rooms.
export function registerBroadcasts(io: RoomSender): () => void {
  const stops = [
    events.on('conversation.created', ({ tenantId, conversation }) => {
      io.to(staffRoom(tenantId)).emit('conversation:new', conversation);
    }),

    events.on('conversation.updated', ({ tenantId, conversation }) => {
      io.to(staffRoom(tenantId))
        .to(conversationRoom(conversation.id))
        .emit('conversation:updated', conversation);
    }),

    events.on('message.created', ({ tenantId, message }) => {
      io.to(staffRoom(tenantId))
        .to(conversationRoom(message.conversationId))
        .emit('message:new', message);
    }),

    // Tickets are for staff only
    events.on('ticket.created', ({ tenantId, ticket }) => {
      io.to(staffRoom(tenantId)).emit('ticket:new', ticket);
    }),
    events.on('ticket.updated', ({ tenantId, ticket }) => {
      io.to(staffRoom(tenantId)).emit('ticket:updated', ticket);
    }),

    // "The assistant is writing a reply": only the people in that conversation hear it
    events.on('assistant.working', ({ conversationId, working }) => {
      io.to(conversationRoom(conversationId)).emit('assistant:working', { conversationId, working });
    }),
  ];

  return () => stops.forEach((stop) => stop());
}