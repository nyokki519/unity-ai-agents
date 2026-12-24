import {describe,it,expect} from 'vitest';
import {buildIncidentInsights} from '../src/incident-insights.js';
import type {IncidentRecord} from '../src/incidents.js';

const now=new Date('2026-12-25T12:00:00.000Z');
const record=(overrides:Partial<IncidentRecord>={}):IncidentRecord=>({
 id:crypto.randomUUID(),key:'discord',status:'warning',firstSeenAt:'2026-12-20T00:00:00.000Z',
 lastSeenAt:'2026-12-21T00:00:00.000Z',occurrenceCount:1,resolvedAt:null,
 transitions:[],responseEvents:[],...overrides
});
describe('incident insights',()=>{
 it('aggregates recurrence, unresolved state, severity, and response outcomes in the rolling 30-day window',()=>{
  const rows=[
   record({occurrenceCount:4,responseEvents:[
    {id:crypto.randomUUID(),at:'2026-12-22T00:00:00.000Z',action:'checked_connection',outcome:'improved'},
    {id:crypto.randomUUID(),at:'2026-12-23T00:00:00.000Z',action:'checked_connection',outcome:'resolved'}
   ]}),
   record({id:crypto.randomUUID(),key:'analytics',status:'critical',resolvedAt:'2026-12-24T00:00:00.000Z',occurrenceCount:2,responseEvents:[
    {id:crypto.randomUUID(),at:'2026-12-24T01:00:00.000Z',action:'checked_connection',outcome:'recurred'}
   ]})
  ];
  const result=buildIncidentInsights(rows,now);
  expect(result).toMatchObject({sampleIncidents:2,unresolved:1,resolved:1,recurrentIncidents:2,recurrenceObservations:4,responseCount:3});
  expect(result.severity).toEqual({warning:1,critical:1,unknown:0});
  expect(result.issues[0]).toMatchObject({key:'discord',recurrences:3,unresolved:1});
  expect(result.actions[0]).toMatchObject({action:'checked_connection',total:3,outcomes:{resolved:1,improved:1,recurred:1}});
 });
 it('excludes records and response events outside the 30-day window and future timestamps',()=>{
  const rows=[
   record({lastSeenAt:'2026-11-20T00:00:00.000Z'}),
   record({id:crypto.randomUUID(),lastSeenAt:'2026-12-26T00:00:00.000Z'}),
   record({id:crypto.randomUUID(),responseEvents:[{id:crypto.randomUUID(),at:'2026-11-20T00:00:00.000Z',action:'other',outcome:'monitoring'}]})
  ];
  const result=buildIncidentInsights(rows,now);
  expect(result.sampleIncidents).toBe(1);
  expect(result.responseCount).toBe(0);
 });
 it('returns a safe empty summary when no incidents exist',()=>{
  const result=buildIncidentInsights([],now);
  expect(result.sampleIncidents).toBe(0);expect(result.unresolved).toBe(0);
  expect(result.issues).toEqual([]);expect(result.actions).toEqual([]);
  expect(result.disclaimer).toContain('因果効果');
 });
 it('keeps low-sample action outcomes countable without presenting them as reliable evidence',()=>{
  const rows=[record({responseEvents:[{id:crypto.randomUUID(),at:'2026-12-22T00:00:00.000Z',action:'other',outcome:'monitoring'}]})];
  const result=buildIncidentInsights(rows,now);
  expect(result.actions[0]?.total).toBe(1);
  expect(result.minimumSampleForBreakdown).toBe(3);
 });
});
