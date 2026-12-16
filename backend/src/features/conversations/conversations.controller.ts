import { Request, Response } from "express";
import { AppError } from "../../shared/errors/AppError";
import { isUuid } from "../../shared/utils/uuid";
import * as service from "./conversations.service";
import type { ConversationStatus } from "./conversations.types";

function conversationId(req: Request): string {
  const id = req.params.id;
  if (!isUuid(id)) {
    throw new AppError(404, "Conversation not found");
  }
  return id;
}

export async function startConversationController(req: Request, res: Response) {
  const conversation = await service.startConversation(req.auth!);
  res.status(201).json({ conversation });
}

export async function listConversationsController(req: Request, res: Response) {
  const { status, limit } = res.locals.query as {
    status?: ConversationStatus;
    limit: number;
  };
  const conversations = await service.listConversations(
    req.auth!,
    status,
    limit,
  );
  res.json({ conversations });
}

export async function getConversationController(req: Request, res: Response) {
  const conversation = await service.getConversation(
    req.auth!,
    conversationId(req),
  );
  res.json({ conversation });
}

export async function listMessagesController(req: Request, res: Response) {
  const { limit } = res.locals.query as { limit: number };
  const messages = await service.listMessages(
    req.auth!,
    conversationId(req),
    limit,
  );
  res.json({ messages });
}

export async function sendMessageController(req: Request, res: Response) {
  const message = await service.sendMessage(
    req.auth!,
    conversationId(req),
    req.body.content,
  );
  res.status(201).json({ message });
}

export async function assignConversationController(
  req: Request,
  res: Response,
) {
  const conversation = await service.assignToMe(req.auth!, conversationId(req));
  res.json({ conversation });
}

export async function closeConversationController(req: Request, res: Response) {
  const conversation = await service.closeConversation(
    req.auth!,
    conversationId(req),
  );
  res.json({ conversation });
}
