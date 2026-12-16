import { GuestOnly } from '@/features/auth/AuthGate';
import { LoginForm } from '@/features/auth/LoginForm';

export default function LoginPage() {
  return (
    <GuestOnly>
      <LoginForm />
    </GuestOnly>
  );
}