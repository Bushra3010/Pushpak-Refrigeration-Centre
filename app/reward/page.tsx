import type { Metadata } from "next";
import { ScratchPage } from "../customer/ScratchWin";

export const metadata: Metadata = { title: "Scratch & Win · Pushpak Refrigeration Centre" };

export default function Page() {
  return <ScratchPage />;
}
