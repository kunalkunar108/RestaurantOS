import "./globals.css";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "RestaurantOS | CURAKART", description: "Restaurant operations, simplified." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
