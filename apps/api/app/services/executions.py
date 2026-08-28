from uuid import uuid4

from sqlalchemy.exc import IntegrityError

from app.db import get_engine
from app.repositories.actions import ActionProposalRepository
from app.repositories.executions import ActionExecutionRepository
from app.schemas import ActionExecutionResponse
from app.services.actions import LOCAL_ACTOR


class ExecutionActionNotFoundError(RuntimeError):
    pass


class ActionNotApprovedError(RuntimeError):
    pass


class UnsupportedExecutableActionError(RuntimeError):
    pass


class DuplicateExecutionError(RuntimeError):
    pass


class ActionExecutionService:
    EXECUTABLE_ACTION_TYPES = {"supervisor_review"}

    def __init__(self, actions: ActionProposalRepository, executions: ActionExecutionRepository) -> None:
        self.actions = actions
        self.executions = executions

    def execute(self, action_id: str) -> ActionExecutionResponse:
        action = self.actions.get(action_id)
        if action is None:
            raise ExecutionActionNotFoundError
        if action["status"] != "approved":
            raise ActionNotApprovedError
        if action["action_type"] not in self.EXECUTABLE_ACTION_TYPES:
            raise UnsupportedExecutableActionError
        if self.executions.get_for_action(action_id) is not None:
            raise DuplicateExecutionError
        execution_id = str(uuid4())
        try:
            self.executions.create_pending({
                "execution_id": execution_id, "action_id": action_id,
                "executed_by": LOCAL_ACTOR,
            })
        except IntegrityError:
            raise DuplicateExecutionError from None
        result = self.executions.complete(
            execution_id,
            f"SIMULATED: Supervisor review task recorded for {action['work_order_id']}; no external action was executed",
        )
        return ActionExecutionResponse.model_validate(result)


def get_action_execution_service() -> ActionExecutionService:
    engine = get_engine()
    return ActionExecutionService(
        ActionProposalRepository(engine), ActionExecutionRepository(engine)
    )
