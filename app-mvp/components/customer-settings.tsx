 'use client';
import { useEffect, useState } from 'react';
import { useAccount } from './account';
type Address={id:string;label:string;recipient:string;phone:string;area:string;address:string};
const empty:Address={id:'',label:'',recipient:'',phone:'',area:'',address:''};
export function CustomerSettings(){
 const {customer,refresh}=useAccount();
 const [profile,setProfile]=useState({name:customer?.name||'',phone:customer?.phone||'',area:customer?.area||''});
 const [addresses,setAddresses]=useState<Address[]>([]),[draft,setDraft]=useState<Address>(empty),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function call(url:string,init?:RequestInit){const r=await fetch(url,init);const d=await r.json() as {error?:string;addresses:Address[]};if(!r.ok)throw Error(d.error||'Please try again.');return d;}
 async function load(){try{setAddresses((await call('/api/account/addresses')).addresses);}catch(e){setMessage(String(e));}}
 useEffect(()=>{void load();},[]);
 async function save(url:string,data:unknown,method='POST'){setBusy(true);setMessage('');try{await call(url,{method,headers:{'content-type':'application/json'},body:JSON.stringify(data)});await refresh();await load();setMessage('Saved.');if(url.endsWith('addresses'))setDraft(empty);}catch(e){setMessage(String(e));}finally{setBusy(false);}}
 return <section className="account-settings"><h2>Your details</h2><form onSubmit={e=>{e.preventDefault();void save('/api/account/profile',profile,'PATCH');}}>
 {(['name','phone','area'] as const).map(key=><label key={key}>{key==='name'?'Full name':key==='phone'?'Phone number':'Area or town'}<input className="acc-input" required={key==='name'} value={profile[key]} onChange={e=>setProfile({...profile,[key]:e.target.value})}/></label>)}
 <p>Email: {customer?.email}. Contact the shop if you need to change your sign-in email.</p><button className="btn btn-solid" disabled={busy}>Save details</button></form>
 <h2>Saved addresses</h2>{addresses.map(a=><article key={a.id}><strong>{a.label}</strong><p>{a.recipient} · {a.phone}<br/>{a.address}, {a.area}</p><button className="btn btn-line" disabled={busy} onClick={()=>setDraft(a)}>Edit</button> <button className="btn btn-line" disabled={busy} onClick={async()=>{setBusy(true);try{await call('/api/account/addresses?id='+encodeURIComponent(a.id),{method:'DELETE'});await load();}catch(e){setMessage(String(e));}finally{setBusy(false);}}}>Remove</button></article>)}
 <form onSubmit={e=>{e.preventDefault();void save('/api/account/addresses',draft);}}><h3>{draft.id?'Edit address':'Add address'}</h3>{(['label','recipient','phone','area','address'] as const).map(key=><label key={key}>{({label:'Address name (e.g. Home)',recipient:'Recipient',phone:'Phone number',area:'Area or town',address:'Street address and directions'})[key]}<input className="acc-input" required maxLength={key==='address'?500:120} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}<button className="btn btn-solid" disabled={busy}>Save address</button>{draft.id?<button type="button" className="btn btn-line" onClick={()=>setDraft(empty)}>Cancel editing</button>:null}</form><p role="status">{message}</p></section>;
}
