from uuid import uuid4

from app.repositories.actions import ActionProposalRepository
from app.repositories.work_orders import WorkOrderRepository
from app.schemas import ActionDecisionRequest, ActionProposalCreate, ActionProposalResponse
from app.db import get_engine


LOCAL_ACTOR = "local-analyst"


class ActionProposalNotFoundError(RuntimeError):
    pass


class WorkOrderNotFoundError(RuntimeError):
    pass


class InvalidActionTransitionError(RuntimeError):
    pass


class ActionProposalService:
    def __init__(self, repository: ActionProposalRepository, work_orders: WorkOrderRepository) -> None:
        self.repository = repository
        self.work_orders = work_orders

    def create(self, work_order_id: str, proposal: ActionProposalCreate) -> ActionProposalResponse:
        if self.work_orders.get_investigation(work_order_id) is None:
            raise WorkOrderNotFoundError
        record = self.repository.create({
            "action_id": str(uuid4()), "work_order_id": work_order_id,
            "created_by": LOCAL_ACTOR, **proposal.model_dump(),
        })
        return ActionProposalResponse.model_validate(record)
    def list(self, work_order_id: str) -> list[ActionProposalResponse]:
        return [ActionProposalResponse.model_validate(item) for item in self.repository.list_for_work_order(work_order_id)]

    def decide(self, action_id: str, decision: str, request: ActionDecisionRequest) -> ActionProposalResponse:
        current = self.repository.get(action_id)
        if current is None:
            raise ActionProposalNotFoundError
        if current["status"] != "pending":
            raise InvalidActionTransitionError
        record = self.repository.decide(action_id, decision, LOCAL_ACTOR, request.review_comment)
        if record is None:
            raise InvalidActionTransitionError
        return ActionProposalResponse.model_validate(record)


def get_action_proposal_service() -> ActionProposalService:
    engine = get_engine()
    return ActionProposalService(ActionProposalRepository(engine), WorkOrderRepository(engine))
