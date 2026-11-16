import { describe, expect, it, vi } from 'vitest';
import { createTaskTracker } from './tracker';

function fakeClient() {
	const handlers = new Map<string, Set<(payload: any) => void>>();
	return {
		handlers,
		on: vi.fn((event: string, handler: (payload: any) => void) => {
			if (!handlers.has(event)) handlers.set(event, new Set());
			handlers.get(event)!.add(handler);
			return () => handlers.get(event)!.delete(handler);
		}),
		emit(event: string, payload: any) {
			for (const handler of handlers.get(event) ?? []) handler(payload);
		},
		listen: vi.fn(async () => {}),
		stopListening: vi.fn(async () => {}),
	};
}

const location = (eta?: object, stageIndex = 0) => ({
	taskId: 't1',
	riderId: 'r1',
	location: { latitude: 6.45, longitude: 3.39, bearing: 90, speed: 8 },
	...(eta ? { eta: { stageIndex, ...eta } } : {}),
	timestamp: '2026-10-28T10:00:00.000Z',
});

describe('createTaskTracker', () => {
	it('follows a delivery from assignment to completion', async () => {
		const client = fakeClient();
		const tracker = createTaskTracker(client as any, 't1');
		const states: any[] = [];
		tracker.subscribe((s) => states.push(s));

		await tracker.start();
		expect(client.listen).toHaveBeenCalledWith('t1');
		expect(tracker.getState().connection).toBe('live');

		client.emit('TASK_ASSIGNED', { taskId: 't1', status: 'ASSIGNED', currentStageIndex: 0, assignedAt: '2026-10-28T09:59:00.000Z' });
		client.emit('RIDER_LOCATION_UPDATE', location({ seconds: 420, meters: 2350 }));

		let s = tracker.getState();
		expect(s.status).toBe('ASSIGNED');
		expect(s.rider).toMatchObject({ riderId: 'r1', latitude: 6.45, longitude: 3.39, bearing: 90, speed: 8 });
		expect(s.eta).toEqual({
			stageIndex: 0,
			seconds: 420,
			meters: 2350,
			arrivesAt: '2026-10-28T10:07:00.000Z',
			updatedAt: '2026-10-28T10:00:00.000Z',
		});

		// The pickup is done: its ETA no longer applies.
		client.emit('STAGE_COMPLETED', { taskId: 't1', stageIndex: 0, nextStageIndex: 1, timestamp: '2026-10-28T10:08:00.000Z' });
		s = tracker.getState();
		expect(s.currentStageIndex).toBe(1);
		expect(s.eta).toBeNull();

		client.emit('RIDER_LOCATION_UPDATE', location({ seconds: 60, meters: 400 }, 1));
		expect(tracker.getState().eta?.stageIndex).toBe(1);

		client.emit('TASK_COMPLETED', { taskId: 't1', status: 'COMPLETED', completedAt: '2026-10-28T10:20:00.000Z' });
		s = tracker.getState();
		expect(s.status).toBe('COMPLETED');
		expect(s.finished).toBe(true);
		expect(s.eta).toBeNull();
		expect(s.events.map((e) => e.type)).toEqual(['TASK_COMPLETED', 'STAGE_COMPLETED', 'TASK_ASSIGNED']);
		expect(states.length).toBeGreaterThan(5);
	});

	it('follows a pooled delivery: grouped price, then stops before it, then its own ETA', async () => {
		const client = fakeClient();
		const tracker = createTaskTracker(client as any, 't1', { initial: { status: 'SCHEDULED' } });
		await tracker.start();
		expect(tracker.getState()).toMatchObject({ pooling: null, stopsBefore: null });

		client.emit('TASK_ASSIGNED', { taskId: 't1', status: 'ASSIGNED', currentStageIndex: 0, assignedAt: '2026-11-16T10:45:00.000Z' });
		client.emit('TASK_POOLING_GROUPED', {
			taskId: 't1',
			status: 'ASSIGNED',
			window: { wave: 'MIDDAY', date: '2026-11-16' },
			sharedWith: 3,
			maxTotal: 210000,
			finalTotal: 171000,
			plannedPickupAt: '2026-11-16T11:05:00.000Z',
			plannedDeliveryAt: '2026-11-16T11:40:00.000Z',
			groupedAt: '2026-11-16T10:45:00.000Z',
		});
		let s = tracker.getState();
		expect(s.status).toBe('ASSIGNED');
		expect(s.pooling).toEqual({
			state: 'GROUPED',
			maxTotal: 210000,
			finalTotal: 171000,
			sharedWith: 3,
			plannedPickupAt: '2026-11-16T11:05:00.000Z',
			plannedDeliveryAt: '2026-11-16T11:40:00.000Z',
		});
		expect(s.events[0]).toMatchObject({ type: 'TASK_POOLING_GROUPED', at: '2026-11-16T10:45:00.000Z' });

		// Its pickup is next: position and ETA.
		client.emit('RIDER_LOCATION_UPDATE', { ...location({ seconds: 300, meters: 1500 }), stopsBefore: 0 });
		expect(tracker.getState()).toMatchObject({ stopsBefore: 0, eta: { seconds: 300 } });

		// On board, another business's stop first: position, no ETA.
		client.emit('STAGE_COMPLETED', { taskId: 't1', stageIndex: 0, nextStageIndex: 1, timestamp: '2026-11-16T11:06:00.000Z' });
		client.emit('RIDER_LOCATION_UPDATE', { ...location(), stopsBefore: 1 });
		s = tracker.getState();
		expect(s.stopsBefore).toBe(1);
		expect(s.eta).toBeNull();
		expect(s.rider).not.toBeNull();

		client.emit('RIDER_LOCATION_UPDATE', { ...location({ seconds: 120, meters: 700 }, 1), stopsBefore: 0 });
		expect(tracker.getState()).toMatchObject({ stopsBefore: 0, eta: { stageIndex: 1, seconds: 120 } });
	});

	it('tracks a pooled delivery that goes alone like any other task', async () => {
		const client = fakeClient();
		const tracker = createTaskTracker(client as any, 't1', { initial: { status: 'SCHEDULED', stopsBefore: 2 } });
		await tracker.start();
		client.emit('TASK_POOLING_SOLO', {
			taskId: 't1',
			status: 'SCHEDULED',
			window: { wave: 'MIDDAY', date: '2026-11-16' },
			reason: 'ROUTE_NOT_TAKEN',
			maxTotal: 210000,
			pickupAt: '2026-11-16T10:15:00.000Z',
			searchExpiresAt: '2026-11-16T12:00:00.000Z',
			soloAt: '2026-11-16T10:15:00.000Z',
		});
		const s = tracker.getState();
		expect(s.status).toBe('SCHEDULED');
		expect(s.pooling).toMatchObject({ state: 'SOLO', maxTotal: 210000, finalTotal: null, sharedWith: null });
		expect(s.stopsBefore).toBeNull();
		expect(s.searchExpiresAt).toBe('2026-11-16T12:00:00.000Z');
	});

	it('follows an errand: a stage that fails moves on, and a question waits for its answer', async () => {
		const client = fakeClient();
		const tracker = createTaskTracker(client as any, 't1');
		await tracker.start();
		client.emit('TASK_IN_PROGRESS', { taskId: 't1', status: 'IN_PROGRESS', currentStageIndex: 0 });
		client.emit('STAGE_FAILED', {
			taskId: 't1',
			stageIndex: 0,
			stage: { type: 'QUEUE', reference: null, status: 'FAILED', reason: 'CLOSED', note: null, endedAt: '2026-11-16T10:10:00.000Z' },
			nextStageIndex: 1,
			totalStages: 3,
			timestamp: '2026-11-16T10:10:00.000Z',
		});
		let s = tracker.getState();
		expect(s.status).toBe('IN_PROGRESS');
		expect(s.currentStageIndex).toBe(1);
		expect(s.events[0]).toMatchObject({ type: 'STAGE_FAILED', at: '2026-11-16T10:10:00.000Z' });

		const approval = { id: 'apr_1', stageIndex: 1, kind: 'SUBSTITUTE', status: 'PENDING', question: 'Swap?', proposal: {}, photo: null, expiresAt: '2026-11-16T10:20:00.000Z', note: null, decidedAt: null };
		client.emit('APPROVAL_REQUESTED', { taskId: 't1', stageIndex: 1, approval });
		expect(tracker.getState().approval).toEqual(approval);
		// Another question's answer leaves this one open.
		client.emit('APPROVAL_RESOLVED', { taskId: 't1', stageIndex: 1, approval: { ...approval, id: 'apr_0', status: 'APPROVED' } });
		expect(tracker.getState().approval?.id).toBe('apr_1');
		client.emit('APPROVAL_RESOLVED', { taskId: 't1', stageIndex: 1, approval: { ...approval, status: 'APPROVED' } });
		s = tracker.getState();
		expect(s.approval).toBeNull();
		expect(s.status).toBe('IN_PROGRESS');
	});

	it('keeps the last ETA when a location update has none', async () => {
		const client = fakeClient();
		const tracker = createTaskTracker(client as any, 't1');
		await tracker.start();
		client.emit('RIDER_LOCATION_UPDATE', location({ seconds: 300, meters: 1500 }));
		client.emit('RIDER_LOCATION_UPDATE', location());
		expect(tracker.getState().eta?.seconds).toBe(300);
	});

	it('follows a booking: its search opens, it keeps looking, then a rider is assigned', async () => {
		const client = fakeClient();
		const tracker = createTaskTracker(client as any, 't1', { initial: { status: 'SCHEDULED' } });
		await tracker.start();
		expect(tracker.getState()).toMatchObject({ status: 'SCHEDULED', finished: false, searchExpiresAt: null });

		client.emit('TASK_DISPATCH_STARTED', {
			taskId: 't1', status: 'PENDING', pickupAt: '2026-11-05T15:00:00.000Z',
			searchExpiresAt: '2026-11-05T15:30:00.000Z', startedAt: '2026-11-05T14:40:00.000Z',
		});
		expect(tracker.getState()).toMatchObject({ status: 'PENDING', searchExpiresAt: '2026-11-05T15:30:00.000Z' });

		client.emit('TASK_SEARCHING', {
			taskId: 't1', status: 'SEARCHING', strategy: 'SCHEDULED',
			searchExpiresAt: '2026-11-05T15:30:00.000Z', searchingAt: '2026-11-05T14:43:00.000Z',
		});
		client.emit('TASK_RIDERS_NEARBY', { taskId: 't1', ridersNearby: 2, detectedAt: '2026-11-05T14:50:00.000Z' });
		let s = tracker.getState();
		expect(s.status).toBe('SEARCHING');
		expect(s.events.map((e) => [e.type, e.at])).toEqual([
			['TASK_RIDERS_NEARBY', '2026-11-05T14:50:00.000Z'],
			['TASK_SEARCHING', '2026-11-05T14:43:00.000Z'],
			['TASK_DISPATCH_STARTED', '2026-11-05T14:40:00.000Z'],
		]);

		client.emit('TASK_ASSIGNED', { taskId: 't1', status: 'ASSIGNED', currentStageIndex: 0, assignedAt: '2026-11-05T14:52:00.000Z' });
		s = tracker.getState();
		expect(s.status).toBe('ASSIGNED');
	});

	it('can be seeded with the search deadline from a task read', () => {
		const tracker = createTaskTracker(fakeClient() as any, 't1', {
			initial: { status: 'SEARCHING', searchExpiresAt: '2026-11-05T15:30:00.000Z' },
		});
		expect(tracker.getState()).toMatchObject({ status: 'SEARCHING', searchExpiresAt: '2026-11-05T15:30:00.000Z' });
	});

	it('ignores other tasks', async () => {
		const client = fakeClient();
		const tracker = createTaskTracker(client as any, 't1');
		await tracker.start();
		client.emit('TASK_CANCELLED', { taskId: 'other', status: 'CANCELLED' });
		client.emit('RIDER_LOCATION_UPDATE', { ...location({ seconds: 1, meters: 1 }), taskId: 'other' });
		expect(tracker.getState()).toMatchObject({ status: null, rider: null, eta: null, events: [] });
	});

	it('can be seeded from a task read', () => {
		const eta = { stageIndex: 1, seconds: 90, meters: 600, arrivesAt: '2026-10-28T10:01:30.000Z', updatedAt: '2026-10-28T10:00:00.000Z' };
		const tracker = createTaskTracker(fakeClient() as any, 't1', { initial: { status: 'IN_PROGRESS', currentStageIndex: 1, eta } });
		expect(tracker.getState()).toMatchObject({ status: 'IN_PROGRESS', currentStageIndex: 1, eta, finished: false });
	});

	it('reports connection changes and failures to listen', async () => {
		const client = fakeClient();
		client.listen.mockRejectedValueOnce(new Error('token endpoint down'));
		const tracker = createTaskTracker(client as any, 't1');
		await tracker.start();
		expect(tracker.getState()).toMatchObject({ connection: 'offline' });
		expect(tracker.getState().error?.message).toBe('token endpoint down');

		client.emit('CONNECTION_OPEN', { state: 'connected' });
		expect(tracker.getState()).toMatchObject({ connection: 'live', error: null });
		client.emit('CONNECTION_RECONNECTING', { attempt: 1, delay: 1000 });
		expect(tracker.getState().connection).toBe('reconnecting');
	});

	it('stops cleanly and can start again', async () => {
		const client = fakeClient();
		const tracker = createTaskTracker(client as any, 't1');
		await tracker.start();
		await tracker.start();
		expect(client.listen).toHaveBeenCalledTimes(1);

		await tracker.stop();
		expect(client.stopListening).toHaveBeenCalledWith('t1');
		expect([...client.handlers.values()].every((set) => set.size === 0)).toBe(true);
		expect(tracker.getState().connection).toBe('idle');

		await tracker.start();
		expect(client.listen).toHaveBeenCalledTimes(2);
	});
});
