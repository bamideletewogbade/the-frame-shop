 'use client';
import {useEffect,useState} from 'react';
import {useAccount} from './account';
type Address={id:string;label:string;phone:string;area:string;address:string;recipient:string};
export function SavedAddressPicker({onChoose}:{onChoose:(a:Address)=>void}){const {customer}=useAccount();const [rows,setRows]=useState<Address[]>([]);useEffect(()=>{if(!customer){setRows([]);return;}fetch('/api/account/addresses').then(r=>r.json()).then(d=>setRows((d as {addresses?:Address[]}).addresses||[])).catch(()=>{});},[customer]);if(!rows.length)return null;return <label>Use a saved address<select className="acc-input" defaultValue="" onChange={e=>{const a=rows.find(a=>a.id===e.target.value);if(a)onChoose(a);}}><option value="">Choose an address</option>{rows.map(a=><option key={a.id} value={a.id}>{a.label} — {a.area}</option>)}</select></label>;}
