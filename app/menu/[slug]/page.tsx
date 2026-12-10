"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const supabase:any=createClient();
type Item={id:string;name:string;description:string|null;price:number;vegetarian:boolean};
type Category={id:string;name:string;items:Item[]};
type MenuData={tenant:{name:string;kind:string};branch:{id:string;name:string;slug:string};tables:{id:string;label:string;capacity:number}[];categories:Category[]};
declare global { interface Window { Razorpay?: any; } }

export default function PublicMenuPage(){
 const params=useParams<{slug:string}>();
 const slug=decodeURIComponent(params.slug);
 const [menu,setMenu]=useState<MenuData|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [cart,setCart]=useState<Record<string,number>>({});
 const [name,setName]=useState("");
 const [phone,setPhone]=useState("");
 const [guestEmail,setGuestEmail]=useState("");
 const [whatsappOptIn,setWhatsappOptIn]=useState(false);
 const [notes,setNotes]=useState("");
 const [submitting,setSubmitting]=useState(false);
 const [placed,setPlaced]=useState<{id:string;order_number:number;total:number;paid?:boolean}|null>(null);
 const [onlinePaymentAvailable,setOnlinePaymentAvailable]=useState(false);
 const [paying,setPaying]=useState(false);
 const [branchSlug,setBranchSlug]=useState<string|null>(null);
 const [tableId,setTableId]=useState("");
 useEffect(()=>{const params=new URLSearchParams(window.location.search);setBranchSlug(params.get("branch"));setTableId(params.get("table")||"");},[]);
 useEffect(()=>{let live=true;setLoading(true);supabase.rpc("get_public_menu",{p_tenant_slug:slug,p_branch_slug:branchSlug}).then(({data,error}:any)=>{if(!live)return;if(error)setError(error.message);else if(!data)setError("This restaurant menu is unavailable.");else setMenu(data);setLoading(false);});fetch("/api/payments/razorpay/availability?tenant_slug="+encodeURIComponent(slug),{cache:"no-store"}).then(r=>r.json()).then(d=>{if(live)setOnlinePaymentAvailable(!!d.available)}).catch(()=>{});return()=>{live=false};},[slug,branchSlug]);
 const items=useMemo(()=>menu?.categories.flatMap(c=>c.items)||[],[menu]);
 const count=Object.values(cart).reduce((a,b)=>a+b,0);
 const total=items.reduce((sum,i)=>sum+i.price*(cart[i.id]||0),0);
 const change=(id:string,delta:number)=>setCart(old=>({...old,[id]:Math.max(0,(old[id]||0)+delta)}));
 const payOnline=async()=>{
  if(!placed||paying)return;setPaying(true);setError("");
  try{
   if(!window.Razorpay){await new Promise<void>((resolve,reject)=>{const script=document.createElement("script");script.src="https://checkout.razorpay.com/v1/checkout.js";script.onload=()=>resolve();script.onerror=()=>reject(new Error("Could not load secure checkout."));document.body.appendChild(script);});}
   const response=await fetch("/api/payments/razorpay/order",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({order_id:placed.id,tenant_slug:slug})});const checkout=await response.json();if(!response.ok)throw new Error(checkout.error||"Could not start checkout.");
   const widget=new window.Razorpay({key:checkout.key_id,amount:checkout.amount,currency:checkout.currency,name:checkout.restaurant_name,description:"Restaurant order #"+checkout.order_number,order_id:checkout.gateway_order_id,handler:async(result:any)=>{try{const verify=await fetch("/api/payments/razorpay/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(result)});const outcome=await verify.json();if(!verify.ok||!outcome.verified)throw new Error(outcome.error||"Payment verification is pending.");setPlaced(old=>old?{...old,paid:true}:old);}catch(err:any){setError(err.message||"Payment verification is pending. The restaurant will reconcile the payment shortly.");}},modal:{ondismiss:()=>setPaying(false)},theme:{color:"#176b4b"}});
   widget.on("payment.failed",(event:any)=>setError(event?.error?.description||"Payment failed. You can retry."));widget.open();
  }catch(err:any){setError(err.message||"Could not start payment.");}finally{setPaying(false);}
 };
 const submit=async(e:FormEvent)=>{e.preventDefault();if(!menu||!count)return;setSubmitting(true);setError("");try{const {data,error}=await supabase.rpc("place_public_order_with_email",{p_tenant_slug:slug,p_branch_slug:menu.branch.slug,p_customer_name:name,p_customer_phone:phone,p_customer_email:guestEmail||null,p_whatsapp_opt_in:whatsappOptIn,p_items:Object.entries(cart).filter(([,q])=>q>0).map(([menu_item_id,quantity])=>({menu_item_id,quantity})),p_notes:notes,p_table_id:tableId||null});if(error)throw error;setPlaced({id:String(data.order_id),order_number:Number(data.order_number),total:Number(data.total)});setCart({});}catch(e:any){setError(e.message||"Could not place your order. Please try again.");}finally{setSubmitting(false);}};
 if(loading)return <main className="public-menu-shell"><div className="public-menu-loading">Loading menu…</div></main>;
 if(error&&!menu)return <main className="public-menu-shell"><div className="public-menu-error"><h1>Menu unavailable</h1><p>{error}</p></div></main>;
 if(placed)return <main className="public-menu-shell"><section className="public-success"><div className="public-success-icon">✓</div><p className="public-kicker">{menu?.tenant.name}</p><h1>Order received</h1><p>Your order <b>#{placed.order_number}</b> has been sent to the restaurant.</p><strong>₹{placed.total.toFixed(2)}</strong>{placed.paid?<p className="public-form-success">Payment confirmed. Thank you.</p>:onlinePaymentAvailable?<button onClick={()=>void payOnline()} disabled={paying}>{paying?"Opening secure checkout…":"Pay online · ₹"+placed.total.toFixed(2)}</button>:<small>Payment will be collected by the restaurant.</small>}{error&&<p className="public-form-error">{error}</p>}<button onClick={()=>setPlaced(null)}>Place another order</button><small>Online payments are processed by the restaurant’s Razorpay account.</small></section></main>;
 return <main className="public-menu-shell"><header className="public-menu-header"><div className="public-brand">Restaurant<span>OS</span></div><span className="public-branch">{menu?.branch.name}</span></header><section className="public-menu-intro"><p className="public-kicker">{menu?.tenant.kind==="cafe"?"CAFE MENU":"RESTAURANT MENU"}</p><h1>{menu?.tenant.name}</h1><p>Choose your favourites and place an order.</p></section>
 {menu?.categories.map(category=><section className="public-category" key={category.id}><h2>{category.name}</h2><div className="public-items">{category.items.map(item=><article className="public-item" key={item.id}><div className="public-item-copy"><div className="public-item-name">{item.name}{item.vegetarian&&<span className="veg-dot"/>}</div><p>{item.description}</p><b>₹{Number(item.price).toFixed(0)}</b></div><div className="public-qty">{cart[item.id]?<><button onClick={()=>change(item.id,-1)} aria-label="Decrease quantity">−</button><b>{cart[item.id]}</b><button onClick={()=>change(item.id,1)} aria-label="Increase quantity">+</button></>:<button onClick={()=>change(item.id,1)}>Add +</button>}</div></article>)}</div>{!category.items.length&&<p className="public-empty">No items currently available.</p>}</section>)}
 <section className="public-checkout"><div className="public-checkout-head"><div><p className="public-kicker">YOUR ORDER</p><h2>Checkout</h2></div><strong>{count} items · ₹{total.toFixed(0)}</strong></div>
 <form onSubmit={submit}>{menu?.tables?.length ? <label>Dining table (optional)<select value={tableId} onChange={e=>setTableId(e.target.value)}><option value="">Takeaway / no table</option>{menu.tables.map(t=><option key={t.id} value={t.id}>{t.label} · {t.capacity} seats</option>)}</select></label> : null}<label>Your name<input required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="Name"/></label><label>Phone number (optional)<input type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Mobile number"/></label><label>Email for order updates (optional)<input type="email" value={guestEmail} onChange={e=>setGuestEmail(e.target.value)} placeholder="you@example.com"/></label><label className="public-consent"><input type="checkbox" checked={whatsappOptIn} onChange={e=>setWhatsappOptIn(e.target.checked)}/> I agree to receive transactional WhatsApp updates about this order.</label><label>Special instructions<textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Any preferences or instructions"/></label>{error&&<p className="public-form-error">{error}</p>}<button disabled={!count||submitting}>{submitting?"Placing order…":"Place order · ₹"+total.toFixed(0)}</button></form><small>Order request only. Restaurant staff will confirm availability and payment.</small></section>
 <footer className="public-menu-footer">Powered by RestaurantOS · CURAKART</footer></main>;
}
