import { CustomerChat } from '@/features/widget/CustomerChat';

export default async function ChatPage({ params }: { params: Promise<{ widgetKey: string }> }) {
  const { widgetKey } = await params;
  return <CustomerChat widgetKey={widgetKey} />;
}