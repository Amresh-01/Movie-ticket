import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { signToken } from '../src/utils/jwt';
import db from '../src/utils/db';

it('staff can create distinct venues and screens with their own seats, without changing legacy screens', async () => {
  const app = createApp();
  const users = await Promise.all((['ADMIN','CUSTOMER'] as const).map(role =>
    db.user.create({data:{role, name:'Fixture', passwordHash:'unused', email:randomUUID()+'@example.test'}})));
  const [admin, customer] = users.map(u=>'Bearer '+signToken({userId:u.id,email:u.email,role:u.role}));
  const venue = {name:'Regal '+randomUUID(), city:'Pune', screen:'Hall 1', timeZone:'Asia/Kolkata', rows:3, columns:6};
  const create = (token:string, overrides={})=>request(app).post('/api/shows/screens')
    .set('Authorization',token).send({...venue,...overrides});
  await create(customer).expect(403);
  await create(admin,{rows:0}).expect(400);
  await create(admin,{timeZone:'Unknown/Zone'}).expect(400);
  const first = (await create(admin).expect(201)).body.data.screen;
  await create(admin,{city:' pune '}).expect(409);
  const second = (await create(admin,{screen:'Hall 2'}).expect(201)).body.data.screen;
  const other = (await create(admin,{city:'Mumbai'}).expect(201)).body.data.screen;
  expect(first.theatreId).toBeTruthy();
  expect(first.theatreId).toBe(second.theatreId);
  expect(other.theatreId).not.toBe(first.theatreId);
  expect(await db.seat.count({where:{screenId:first.id}})).toBe(18);
  const movie = await db.movie.create({data:{title:'Fixture',description:'Cinema',durationMin:90}});
  const id = randomUUID();
  await request(app).post('/api/shows').set('Authorization',admin).send({
    screenId:first.id,movieId:movie.id,price:'145.50',startTime:new Date(Date.now()+86400000).toISOString(),
  }).expect(201);
  const result = await request(app).get('/api/movies/'+movie.id).expect(200);
  const show = result.body.data.movie.shows[0];
  expect(show.screen.theatre.city).toBe('Pune');
  const map = await request(app).get('/api/shows/'+show.id+'/seats').expect(200);
  expect(map.body.data.show.screenName).toContain(venue.name);
  expect(map.body.data.seats).toHaveLength(18);
  const old = await db.screen.create({data:{id,name:'Legacy'}});
  const list = await request(app).get('/api/shows/screens').set('Authorization',admin).expect(200);
  expect(list.body.data.screens.find((s:{id:string})=>s.id===old.id).name).toBe('Legacy');
});
