import { createFileRoute } from '@tanstack/react-router';
import { SiteFollowUps, siteFollowUpsQuery } from '../../components/SiteFollowUps';
export const Route=createFileRoute('/_app/follow-ups')({
  head:()=>({meta:[{title:'Follow-ups · SF Vector Activity and Treatment Tracker'}]}),
  validateSearch:(search:Record<string,unknown>)=>({site:typeof search.site==='string'?search.site:''}),
  loader:({context})=>context.queryClient.query(siteFollowUpsQuery).catch(()=>undefined),
  component:FollowUpsPage,
});
function FollowUpsPage(){const {site}=Route.useSearch();return <SiteFollowUps key={site} initialSite={site}/>;}
