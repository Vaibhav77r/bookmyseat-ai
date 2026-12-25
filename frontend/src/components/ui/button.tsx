import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff5665] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-[#ff5665] text-white hover:bg-[#ff6d7a]',
        secondary: 'border border-[#2b2b37] bg-[#0b0b10] text-[#faf9fc] hover:border-[#ff5665]/60',
        ghost: 'text-[#aaaaba] hover:bg-[#1c1c28] hover:text-[#faf9fc]',
        destructive: 'border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25',
      },
      size: {
        default: 'min-h-[44px] px-4 py-2',
        sm: 'min-h-[36px] px-3 py-1.5 text-xs rounded-lg',
        lg: 'min-h-[48px] px-6 py-2.5 text-sm',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size, className }))} {...props} />
  )
);
Button.displayName = 'Button';
