import {useEffect,useState} from 'react';
import {SignIn} from '../SignIn.tsx';
import {labPeople,type PeopleList} from '../backend.ts';
import {restoreSession,type Me} from '../signin.ts';
export function EstateIdentity(){
  const [people,setPeople]=useState<PeopleList|null>(null),[me,setMe]=useState<Me|null>(null);
  async function refresh(){const list=await labPeople();setPeople(list);if(list?.signin)setMe(await restoreSession());}
  useEffect(()=>{void refresh();},[]);
  return <div className="rounded-xl border border-line p-3">{people?.file&&people.people.length?<SignIn people={people} me={me} on={!!people.signin} onMe={setMe} onRegistered={()=>void refresh()} entries={[]}/>:<p>Start the existing sign-in bridge to request or approve live fixes.</p>}</div>;
}
