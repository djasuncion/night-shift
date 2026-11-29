// shadcn/ui input (base-nova), restyled for the paper desk.
import { Input as InputPrimitive } from "@base-ui/react/input";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn("min-h-11 w-full min-w-0 rounded-sm border border-ink/60 bg-sheet px-3 text-base text-ink", className)}
      {...props}
    />
  );
}
