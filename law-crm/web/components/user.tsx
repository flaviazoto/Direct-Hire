"use client";
import { createContext, useContext } from "react";

export type User = { id: string; name: string; email: string; role: "ADMIN" | "LAWYER" | "STAFF"; office: string; currency: string };
export const UserCtx = createContext<User | null>(null);
export const useUser = () => useContext(UserCtx);
export const useCurrency = () => useContext(UserCtx)?.currency ?? "USD";
