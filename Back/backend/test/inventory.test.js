import assert from 'node:assert/strict';
import test from 'node:test';
import {applyCommand,applyScan,emptyState} from '../src/domain/inventory.js';

function shelfWithTwoBooks(){
 const empty=applyCommand(emptyState(),{type:'addBookcase',name:'Salon',shelves:[{name:'Üst'}]}),shelfId=empty.shelves[0].id;
 const scan=(state,rows)=>applyScan(state,{shelfIds:[shelfId],
  observations:rows.map(([id],i)=>({id,shelfId,position:i+1,ocrText:id})),
  decisions:rows.map(([id,bookId])=>({observationId:id,bookId:bookId||null}))});
 const state=scan(empty,[['A'],['B']]);
 return {state,scan,a:state.books[0].id,b:state.books[1].id};
}
const summary=state=>state.changes.map(c=>[c.title,c.type]);

test('a missing book is reported once, not on every later scan',()=>{
 const {state,scan,a}=shelfWithTwoBooks();
 const second=scan(state,[['A',a]]);
 assert.deepEqual(summary(second),[['B','missing']]);
 assert.deepEqual(summary(scan(second,[['A',a]])),[]);
});

test('a missing book that returns to its old place is recorded as found',()=>{
 const {state,scan,a,b}=shelfWithTwoBooks();
 const back=scan(scan(state,[['A',a]]),[['A',a],['B',b]]);
 assert.deepEqual(summary(back),[['B','found']]);
 assert.equal(back.changes[0].previous,null);
 assert.equal(back.books[1].status,'present');
});
