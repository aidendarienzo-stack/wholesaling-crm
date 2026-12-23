import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
export const Card = ({ className, ...p }: ComponentProps<"section">) => <section className={cn("rounded-lg border bg-card p-5", className)} {...p} />;
export const CardTitle = ({ className, ...p }: ComponentProps<"h2">) => <h2 className={cn("font-semibold", className)} {...p} />;
