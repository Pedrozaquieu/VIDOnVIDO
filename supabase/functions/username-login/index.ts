import {createClient} from 'npm:@supabase/supabase-js@2.49.1';
import {createHandler} from './handler.mjs';
Deno.serve(createHandler({createClient,env:name=>Deno.env.get(name)}));
