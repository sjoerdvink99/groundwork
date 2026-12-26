from openai import (
    APIConnectionError,
    APIStatusError,
    APITimeoutError,
    AuthenticationError,
    InternalServerError,
    NotFoundError,
    OpenAIError,
    PermissionDeniedError,
    RateLimitError,
)


class ModelError(RuntimeError):
    pass


class ModelReplyError(ModelError):
    pass


class ModelTimeoutError(ModelError):
    pass


class ModelUnavailableError(ModelError):
    pass


MODEL_ERRORS = (OpenAIError, ModelError)

RETRYABLE_MODEL_ERRORS = (
    RateLimitError,
    APIConnectionError,
    APITimeoutError,
    InternalServerError,
    ModelTimeoutError,
    ModelUnavailableError,
)

TIMEOUT_ERRORS = (APITimeoutError, ModelTimeoutError)

_UNEXPECTED = "Something went wrong while running this operation."

_MESSAGES: tuple[tuple[type[Exception], str], ...] = (
    (
        ModelReplyError,
        "The model replied in a form that could not be read. Try again or pick a larger model.",
    ),
    (
        APITimeoutError,
        "The language model took too long to answer. Try again or pick a faster model.",
    ),
    (
        APIConnectionError,
        "The language model cannot be reached. Check that it is running or pick another model.",
    ),
    (AuthenticationError, "The model provider rejected the API key."),
    (PermissionDeniedError, "The API key has no access to this model."),
    (NotFoundError, "The provider does not offer the selected model."),
    (RateLimitError, "The model provider is limiting requests. Wait a moment and try again."),
    (APIStatusError, "The model provider returned an error. Try again in a moment."),
)


def describe_failure(exc: BaseException) -> str:
    for kind, message in _MESSAGES:
        if isinstance(exc, kind):
            return message
    return str(exc) if isinstance(exc, ModelError) else _UNEXPECTED
