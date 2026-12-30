import { createFileRoute } from '@tanstack/react-router';
import { TreatmentSitesDashboard } from '../../components/TreatmentSitesDashboard';
export const Route=createFileRoute('/_app/treatment-sites')({
  head:()=>({meta:[{title:'Treatment sites · SF Vector Activity and Treatment Tracker'}]}),
  component:TreatmentSitesDashboard,
});
