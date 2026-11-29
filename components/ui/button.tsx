import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-[var(--radius-input)] border border-transparent font-medium whitespace-nowrap transition-[transform,background-color,border-color,box-shadow] duration-150 select-none focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-[var(--color-danger)] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          'bg-[var(--color-accent)] text-[var(--color-accent-ink)] shadow-sm hover:bg-[var(--color-accent-deep)]',
        outline:
          'border-[var(--color-rule)] bg-[var(--color-surface-white)] text-[var(--color-ink)] hover:bg-[var(--color-paper-2)]',
        secondary:
          'bg-[var(--color-paper-2)] text-[var(--color-ink)] border border-[var(--color-rule-subtle)] hover:bg-[var(--color-paper-3)]',
        ghost:
          'text-[var(--color-ink)] hover:bg-[var(--color-paper-2)]',
        destructive:
          'bg-[var(--color-danger-soft)] text-[var(--color-danger-ink)] border border-[var(--color-danger)]/20 hover:bg-[var(--color-danger-soft)]/80',
        ink:
          'bg-[var(--color-ink)] text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]',
        link:
          'text-[var(--color-accent-deep)] underline-offset-4 hover:underline',
      },
      size: {
        default:
          'h-10 gap-2 px-4 text-sm',
        xs: 'h-7 gap-1 px-2.5 text-xs',
        sm: 'h-8 gap-1.5 px-3 text-xs',
        lg: 'h-11 gap-2.5 px-5 text-sm',
        icon: 'size-9',
        'icon-xs': 'size-7',
        'icon-sm': 'size-8',
        'icon-lg': 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
