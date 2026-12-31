"""Check package installation, SQL access and development server wiring.
The probes are never sent to the model, copied into its project or scored.
"""
from trial import exercise, OUT, START, NEXT, paths
import sys
import json

stack = sys.argv[1]
OUT.mkdir(exist_ok=True)
probe = {
    "next": """import {PostgrestClient} from '@supabase/postgrest-js'
export async function GET(){
  const {data,error}=await new PostgrestClient('http://127.0.0.1:3001').from('probe').select()
  if(error) throw Error(JSON.stringify(error))
  return Response.json(data)
}""",
    "tan": """import {Hono} from 'hono'
import postgres from 'postgres'
import {drizzle} from 'drizzle-orm/postgres-js'
import {sql} from 'drizzle-orm'
export default new Hono().get('/',async c=>c.json(await drizzle(postgres(process.env.DATABASE_URL)).execute(sql`select * from probe`)))""",
    "vit": """import {jsonResource} from '@vitnode/api/lib/json-resource'
import {z} from 'zod'
import postgres from 'postgres'
import {drizzle} from 'drizzle-orm/postgres-js'
import {sql} from 'drizzle-orm'
export default jsonResource({actor:()=>({}),input:z.never(),read:async()=>drizzle(postgres(process.env.DATABASE_URL)).execute(sql`select * from probe`),write:async()=>false})""",
}
test = dict(zip(paths(stack), ["create table probe(id integer);",probe[stack],"export default function Probe(){return null}"]))
ok, log = exercise("probe", stack, {**(NEXT if stack=="next" else START), **test}, smoke=True)
print(json.dumps({"preflight":stack,"ok":ok,"server":log}),flush=True)
if not ok:
    raise SystemExit(1)
