import { createFileRoute } from '@tanstack/react-router';
import { TreatmentSitesDashboard, treatmentSiteDashboardQuery, treatmentSitesAccessQuery } from '../../components/TreatmentSitesDashboard';
export const Route=createFileRoute('/_app/treatment-sites')({
  head:()=>({meta:[{title:'Treatment sites · SF Vector Activity and Treatment Tracker'}]}),
  loader:async({context})=>{
    const access=await context.queryClient.query(treatmentSitesAccessQuery).catch(()=>null);
    if(access?.isSupervisor)await context.queryClient.query(treatmentSiteDashboardQuery).catch(()=>undefined);
  },
  component:TreatmentSitesDashboard,
});
