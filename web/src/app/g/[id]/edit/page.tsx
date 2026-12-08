"use client";
import { use, useCallback } from "react";
import { useRouter } from "next/navigation";
import { GadgetModal } from "@/components/GadgetForm";
import { TopBar } from "@/components/ui";
import { useGadget } from "@/lib/useCatalogue";

export default function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { gadget, state } = useGadget(id);
  const close = useCallback(() => router.replace(`/g/${id}`), [router, id]);
  return (
    <>
      <TopBar />
      {state === "loading" && <div className="loading">Loading…</div>}
      {state === "missing" && <main className="wrap page"><p className="msg">This gadget doesn&apos;t exist any more.</p></main>}
      {gadget && <GadgetModal key={gadget.updated_at} initial={gadget} editingId={gadget.id} onClose={close} />}
    </>
  );
}
