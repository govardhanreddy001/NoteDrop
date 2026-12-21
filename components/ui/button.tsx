import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
const variants = cva(
  "btn inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all disabled:opacity-50 disabled:pointer-events-none",
  {
    variants: {
      variant: {
        default: "primary",
        outline: "outlineBtn",
        ghost: "ghost",
        destructive: "bg-red-600 text-white",
      },
    },
    defaultVariants: { variant: "default" },
  },
);
export function Button({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof variants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp className={twMerge(variants({ variant }), className)} {...props} />
  );
}
