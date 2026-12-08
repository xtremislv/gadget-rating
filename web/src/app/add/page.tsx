"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Old link: adding now happens in the popup on the home page.
export default function AddPage() {
  const router = useRouter();
  useEffect(() => { router.replace("/?add=1"); }, [router]);
  return <div className="loading">Opening…</div>;
}
