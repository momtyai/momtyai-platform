import test from 'node:test';
import assert from 'node:assert/strict';
import { validSchedule, workingWindows, timeLeft } from '../public/deadlines.js';

const schedule={open:'09:00',close:'18:00',off:[5],holidays:['2026-12-26'],acceptHours:2,prepareHours:8};
const syriaTime=value=>Date.parse(value+'+03:00');

test('Thursday evening carries through Friday and a Saturday holiday in Damascus',()=>{
  const windows=workingWindows(syriaTime('2026-12-24T17:30'),2,schedule);
  assert.equal(windows.at(-1)[1],syriaTime('2026-12-27T10:30'));
  assert.equal(timeLeft(windows,syriaTime('2026-12-25T12:00')),90*60000);
  assert.equal(timeLeft(windows,syriaTime('2026-12-27T10:31')),0);
  const next=workingWindows(windows.at(-1)[1],8,schedule);
  assert.equal(next.at(-1)[1],syriaTime('2026-12-28T09:30'));
  assert.equal(workingWindows(syriaTime('2026-12-24T18:00'),8,schedule).at(-1)[1],syriaTime('2026-12-27T17:00'));
});

test('invalid holidays and schedules with no working time are rejected',()=>{
  assert.ok(validSchedule(schedule));
  for (const changes of [{off:[0,1,2,3,4,5,6]},{open:'19:00'},{holidays:['2026-02-30']},{acceptHours:0}]) {
    assert.equal(validSchedule({...schedule,...changes}),false);
  }
});
