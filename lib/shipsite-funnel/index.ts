// Compatibility for measurement kits distributed with only the .d.ts. The kit's
// sibling JS module takes precedence whenever included. No paid offers here.
export const eventAliases: Readonly<Record<string,string>> = Object.freeze({});
let listening = false;
export function installShipsiteFunnel(track:(name:string, props:Record<string,string|number|boolean>)=>void, mayReport=()=>true){
  if(listening) return;
  listening=true;
  function report(name:string,el:HTMLElement){
    if(!mayReport())return;
    const {shipsiteMoment,shipsiteOffer,product,experiment,variant}=el.dataset;
    track(name,{where:shipsiteMoment||'page',offer:shipsiteOffer||'',product:product||'',experiment:experiment||'',variant:variant||''});
  }
  document.addEventListener('click',e=>{
    const cta=e.target instanceof Element && e.target.closest<HTMLElement>('[data-shipsite-cta]');
    if(cta)report('cta_click',cta);
  },true);
  const seen=new WeakSet<Element>();
  const views=new IntersectionObserver(entries=>entries.forEach(entry=>{
    if(entry.isIntersecting && entry.target instanceof HTMLElement && !seen.has(entry.target)){
      seen.add(entry.target);views.unobserve(entry.target);report('paywall_shown',entry.target);
    }
  }));
  function detect(){document.querySelectorAll('[data-shipsite-paywall]').forEach(el=>{if(!seen.has(el))views.observe(el)});}
  detect();new MutationObserver(detect).observe(document.body,{childList:true,subtree:true});
}
