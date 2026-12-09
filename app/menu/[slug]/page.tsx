"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const supabase:any=createClient();
type Item={id:string;name:string;description:string|null;price:number;vegetarian:boolean};
type Category={id:string;name:string;items:Item[]};
type MenuData={tenant:{name:string;kind:string};branch:{id:string;name:string;slug:string};tables:{id:string;label:string;capacity:number}[];categories:Category[]};

export default function PublicMenuPage(){
 const params=useParams<{slug:string}>();
 const slug=decodeURIComponent(params.slug);
 const [menu,setMenu]=useState<MenuData|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [cart,setCart]=useState<Record<string,number>>({});
 const [name,setName]=useState("");
 const [phone,setPhone]=useState("");
 const [notes,setNotes]=useState("");
 const [submitting,setSubmitting]=useState(false);
 const [placed,setPlaced]=useState<{order_number:number;total:number}|null>(null);
 const [branchSlug,setBranchSlug]=useState<string|null>(null);
 const [tableId,setTableId]=useState("");
 useEffect(()=>{const params=new URLSearchParams(window.location.search);setBranchSlug(params.get("branch"));setTableId(params.get("table")||"");},[]);
 useEffect(()=>{let live=true;setLoading(true);supabase.rpc("get_public_menu",{p_tenant_slug:slug,p_branch_slug:branchSlug}).then(({data,error}:any)=>{if(!live)return;if(error)setError(error.message);else if(!data)setError("This restaurant menu is unavailable.");else setMenu(data);setLoading(false);});return()=>{live=false};},[slug,branchSlug]);
 const items=useMemo(()=>menu?.categories.flatMap(c=>c.items)||[],[menu]);
 const count=Object.values(cart).reduce((a,b)=>a+b,0);
 const total=items.reduce((sum,i)=>sum+i.price*(cart[i.id]||0),0);
 const change=(id:string,delta:number)=>setCart(old=>({...old,[id]:Math.max(0,(old[id]||0)+delta)}));
 const submit=async(e:FormEvent)=>{e.preventDefault();if(!menu||!count)return;setSubmitting(true);setError("");try{const {data,error}=await supabase.rpc("place_public_order",{p_tenant_slug:slug,p_branch_slug:menu.branch.slug,p_customer_name:name,p_customer_phone:phone,p_items:Object.entries(cart).filter(([,q])=>q>0).map(([menu_item_id,quantity])=>({menu_item_id,quantity})),p_notes:notes,p_table_id:tableId||null});if(error)throw error;setPlaced({order_number:Number(data.order_number),total:Number(data.total)});setCart({});}catch(e:any){setError(e.message||"Could not place your order. Please try again.");}finally{setSubmitting(false);}};
 if(loading)return <main className="public-menu-shell"><div className="public-menu-loading">Loading menu…</div></main>;
 if(error&&!menu)return <main className="public-menu-shell"><div className="public-menu-error"><h1>Menu unavailable</h1><p>{error}</p></div></main>;
 if(placed)return <main className="public-menu-shell"><section className="public-success"><div className="public-success-icon">✓</div><p className="public-kicker">{menu?.tenant.name}</p><h1>Order received</h1><p>Your order <b>#{placed.order_number}</b> has been sent to the restaurant.</p><strong>₹{placed.total.toFixed(2)}</strong><button onClick={()=>setPlaced(null)}>Place another order</button><small>Payment will be collected by the restaurant.</small></section></main>;
 return <main className="public-menu-shell"><header className="public-menu-header"><div className="public-brand">Restaurant<span>OS</span></div><span className="public-branch">{menu?.branch.name}</span></header><section className="public-menu-intro"><p className="public-kicker">{menu?.tenant.kind==="cafe"?"CAFE MENU":"RESTAURANT MENU"}</p><h1>{menu?.tenant.name}</h1><p>Choose your favourites and place an order.</p></section>
 {menu?.categories.map(category=><section className="public-category" key={category.id}><h2>{category.name}</h2><div className="public-items">{category.items.map(item=><article className="public-item" key={item.id}><div className="public-item-copy"><div className="public-item-name">{item.name}{item.vegetarian&&<span className="veg-dot"/>}</div><p>{item.description}</p><b>₹{Number(item.price).toFixed(0)}</b></div><div className="public-qty">{cart[item.id]?<><button onClick={()=>change(item.id,-1)} aria-label="Decrease quantity">−</button><b>{cart[item.id]}</b><button onClick={()=>change(item.id,1)} aria-label="Increase quantity">+</button></>:<button onClick={()=>change(item.id,1)}>Add +</button>}</div></article>)}</div>{!category.items.length&&<p className="public-empty">No items currently available.</p>}</section>)}
 <section className="public-checkout"><div className="public-checkout-head"><div><p className="public-kicker">YOUR ORDER</p><h2>Checkout</h2></div><strong>{count} items · ₹{total.toFixed(0)}</strong></div>
 <form onSubmit={submit}>{menu?.tables?.length ? <label>Dining table (optional)<select value={tableId} onChange={e=>setTableId(e.target.value)}><option value="">Takeaway / no table</option>{menu.tables.map(t=><option key={t.id} value={t.id}>{t.label} · {t.capacity} seats</option>)}</select></label> : null}<label>Your name<input required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="Name"/></label><label>Phone number (optional)<input type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Mobile number"/></label><label>Special instructions<textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Any preferences or instructions"/></label>{error&&<p className="public-form-error">{error}</p>}<button disabled={!count||submitting}>{submitting?"Placing order…":"Place order · ₹"+total.toFixed(0)}</button></form><small>Order request only. Restaurant staff will confirm availability and payment.</small></section>
 <footer className="public-menu-footer">Powered by RestaurantOS · CURAKART</footer></main>;
}
