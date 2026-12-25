import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
  {
    variants: {
      variant: {
        default: 'border-[#ff5665]/40 bg-[#ff5665]/15 text-[#ff9da6]',
        emerald: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
        amber: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
        rose: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
        blue: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
        slate: 'border-[#2b2b37] bg-[#0b0b10] text-[#aaaaba]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
