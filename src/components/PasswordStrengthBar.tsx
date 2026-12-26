interface PasswordStrengthBarProps {
  password: string;
}

export function getPasswordScore(password: string): { score: number; label: string } {
  if (!password) return { score: 0, label: 'Enter a password' };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  const labels = ['Weak', 'Fair', 'Moderate', 'Strong', 'Very strong'];
  return { score, label: labels[score] || 'Weak' };
}

export function PasswordStrengthBar({ password }: PasswordStrengthBarProps) {
  const { score, label } = getPasswordScore(password);
  const barColors = [
    'bg-[#383832]',
    'bg-[#E36B65]',
    'bg-[#C9AA72]',
    'bg-[#E0BC87]',
    'bg-[#4CAF78]',
  ];

  return (
    <div className="mt-2 space-y-1.5">
      <div className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1 rounded-full transition-colors ${
              score >= step ? barColors[score] : 'bg-[#383832]'
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-xs text-[#AAA9A1]">
        <span>Strength: {label}</span>
        <span>8+ chars, upper, lower &amp; number</span>
      </div>
    </div>
  );
}
