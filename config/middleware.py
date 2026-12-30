"""Keep the admin panel login separate from the ERP login."""
from django.conf import settings

ADMIN_COOKIE = "admin_sessionid"


class SeparateAdminSessionMiddleware:
    """Under /admin/ use its own session cookie. Must be placed above SessionMiddleware."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not request.path.startswith("/admin/"):
            return self.get_response(request)

        name = settings.SESSION_COOKIE_NAME
        cookies = request.COOKIES.copy()
        admin_key = cookies.pop(ADMIN_COOKIE, None)
        cookies.pop(name, None)
        if admin_key:
            cookies[name] = admin_key
        request.COOKIES = cookies

        response = self.get_response(request)

        session_cookie = response.cookies.pop(name, None)
        if session_cookie is not None:
            response.cookies[ADMIN_COOKIE] = session_cookie.value
            admin_cookie = response.cookies[ADMIN_COOKIE]
            for attribute, value in session_cookie.items():
                admin_cookie[attribute] = value
        return response
