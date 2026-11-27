from fastapi import APIRouter
from app.api.v1 import auth, admin, candidates, invitations, exams, questions, engine, proctoring, results, feedback, assignments
api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(admin.router)
api_router.include_router(candidates.router)
api_router.include_router(invitations.router)
api_router.include_router(exams.router)
api_router.include_router(questions.router)
api_router.include_router(engine.router)
api_router.include_router(proctoring.router)
api_router.include_router(results.router)
api_router.include_router(feedback.router)
api_router.include_router(assignments.router)
