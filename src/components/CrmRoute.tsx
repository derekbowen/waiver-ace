import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useNoindex } from '@/hooks/useNoindex';
import { supabase } from '@/integrations/supabase/client';
export function CrmRoute({children}:{children:ReactNode}) {
 const {user,loading}=useAuth();const [allowed,setAllowed]=useState<boolean|null>(null);useNoindex();
 useEffect(()=>{setAllowed(null);if(!user)return;let alive=true;void supabase.rpc('is_crm_admin').then(({data,error})=>{if(alive)setAllowed(!error&&data===true);});return()=>{alive=false;};},[user?.id]);
 if(loading)return null;if(!user)return <Navigate to="/login" replace/>;
 if(allowed===null)return <p className="p-8 text-sm text-muted-foreground">Checking CRM access…</p>;
 if(!allowed)return <Navigate to="/dashboard" replace/>;
 return <>{children}</>;
}