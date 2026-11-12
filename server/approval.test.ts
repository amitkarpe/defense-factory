import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from './store.ts';
import {approvalSchema,propose,approve} from './approval.ts';
test('frozen selection, roles, separate approver, replay refusal and readback ledger',()=>{
  const db=openStore();approvalSchema(db);
  const requester={name:'Sample requester',role:'ops' as const}, approver={name:'Sample approver',role:'manager' as const};
  const items=[{id:'mock-1-s3-0002',revision:1},{id:'mock-1-s3-0005',revision:1}];
  try {
    assert.throws(()=>propose(db,approver,items));
    assert.throws(()=>propose(db,requester,[...items,items[0]]));
    const plan=propose(db,requester,items);
    assert.throws(()=>approve(db,requester,plan.id));
    assert.throws(()=>approve(db,{...approver,name:requester.name},plan.id));
    const stale=propose(db,requester,items);
    const done=approve(db,approver,plan.id);
    assert.equal(done.result.length,2);assert.equal(done.result[0]?.finding,'Compliant');
    assert.throws(()=>approve(db,approver,plan.id));
    assert.throws(()=>approve(db,approver,stale.id));
    assert.equal(db.prepare("SELECT count(*) n FROM events WHERE action='rechecked'").get()!.n,1);
  }finally{db.close();}
});
