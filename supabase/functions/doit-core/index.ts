import { handle } from './core.mjs'
Deno.serve((request: Request) => handle(request, (key: string) => Deno.env.get(key)))
