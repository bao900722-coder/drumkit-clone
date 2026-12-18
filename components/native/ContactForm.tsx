'use client';
import {useState} from 'react';
import type {support} from '../../lib/ui-strings';
export default function ContactForm({labels:t}:{labels:typeof support}){
  const [pending,setPending]=useState(false);
  const [status,setStatus]=useState('');
  return <form data-shipsite-contact="" className="support-form" onSubmit={async e=>{
    e.preventDefault(); if(pending)return;
    const form=e.currentTarget;
    setPending(true);setStatus(t.pending);
    try {
      const res=await fetch('/api/_site/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))});
      if(res.ok&&(await res.json()).ok){setStatus(t.success);form.reset()}
      else setStatus(res.status===429?t.limit:t.failure);
    }catch{setStatus(t.failure)}finally{setPending(false)}
  }}>
    <label>{t.email}<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>
    <label>{t.message}<textarea name="message" rows={5} required maxLength={5000}/></label>
    <button type="submit" className="ss-primary" disabled={pending}>{pending?t.pending:t.send}</button>
    <p data-shipsite-status="" role="status" aria-live="polite">{status}</p>
  </form>
}
