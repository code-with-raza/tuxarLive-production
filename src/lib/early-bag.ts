import type { CartItem } from "@/store/shop";

export const earlyBag: {
  selection?: {slug:string; color:string; size:string; qty:number; cm:boolean};
  pending?: Promise<void>;
  added?: CartItem;
  detach?: () => void;
  closed?: boolean;
} = {};
