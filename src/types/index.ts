/**
 * TypeScript type definitions for the SendRelay browser SDK
 *
 * @module types
 */

// Event types
export type {
	EventType,
	Location,
	Stage,
	TaskCreatedEvent,
	TaskDispatchStartedEvent,
	TaskSearchingEvent,
	TaskRidersNearbyEvent,
	TaskOfferedEvent,
	TaskAssignedEvent,
	TaskInProgressEvent,
	TaskCompletedEvent,
	TaskFailedEvent,
	TaskCancelledEvent,
	StageCompletedEvent,
	TaskPoolingGroupedEvent,
	TaskPoolingSoloEvent,
	StageFailedEvent,
	ApprovalRequestedEvent,
	ApprovalResolvedEvent,
	RealtimeApproval,
	PooledEventWindow,
	PaymentPendingEvent,
	PaymentReleasedEvent,
	PaymentDisputedEvent,
	PaymentDisputeResolvedEvent,
	RiderLocationUpdateEvent,
	RiderRouteEta,
	NewTaskOfferEvent,
	ConnectionOpenEvent,
	ConnectionCloseEvent,
	ConnectionErrorEvent,
	ConnectionReconnectingEvent,
	TokenExpiringEvent,
	EventPayloadMap,
	EventHandler,
} from './events';

// Common types
export type {
	ConnectionState,
	SubscriptionType,
	SubscriptionOptions,
	Subscription,
} from './common';
