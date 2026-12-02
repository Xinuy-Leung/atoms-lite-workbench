import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'outline' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-[#16181D] text-[#F4F2EE] hover:bg-[#E8501F] border border-[#16181D] hover:border-[#E8501F]',
  outline: '!bg-transparent text-[#16181D] border border-[#DAD6CE] hover:border-[#16181D]',
  danger: 'bg-[#C8342B] text-white border border-[#C8342B] hover:brightness-95',
};

export function Btn({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded px-3 text-xs font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
