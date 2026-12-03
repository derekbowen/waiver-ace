import { supabase } from "@/integrations/supabase/client";
import { observePasswordRecovery } from "./password-recovery";

const subscription = observePasswordRecovery(supabase.auth);
if (import.meta.hot) import.meta.hot.dispose(() => subscription.unsubscribe());