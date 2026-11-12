import {mkdirSync,lstatSync,realpathSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {homedir} from 'node:os';
import {timingSafeEqual,randomBytes} from 'node:crypto';
import {LAB} from '../bridge/lab.ts';
export const estateDatabasePath=()=>process.env.DF_ESTATE_DB??`${homedir()}/.config/defense-factory/estate-${LAB.name}.sqlite`;
export function privatePath(input:string) {
  const path=resolve(input);mkdirSync(dirname(path),{recursive:true,mode:0o700});
  try{if(lstatSync(path).isSymbolicLink())throw new Error('Private file cannot be a symlink');}
  catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  const parent=realpathSync(dirname(path));
  for(let p=parent;;p=dirname(p)){if(existsSync(join(p,'.git')))throw new Error('Private file must be outside Git');if(dirname(p)===p)break;}
  return join(parent,path.slice(dirname(path).length+1));
}
export const tokenPath=()=>privatePath(process.env.DF_ESTATE_TOKEN_FILE??`${homedir()}/.config/defense-factory/estate-token`);
export function authorized(header:string|undefined) {
  try {
    const path=tokenPath(),s=lstatSync(path);
    if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o777)!==0o600||s.uid!==process.getuid?.()||s.size>1024)return false;
    const expected=readFileSync(path,'utf8').trim();
    if(!/^[a-f0-9]{64}$/.test(expected)||!header?.startsWith('Bearer '))return false;
    const got=Buffer.from(header.slice(7)),want=Buffer.from(expected);
    return got.length===want.length&&timingSafeEqual(got,want);
  }catch{return false;}
}
export function makeToken() {
  process.umask(0o077);const path=tokenPath();
  if(existsSync(path))throw new Error('Token already exists; kept unchanged');
  writeFileSync(path,randomBytes(32).toString('hex')+'\n',{mode:0o600,flag:'wx'});
}
