using System;
using System.Collections.Generic;
using System.Configuration;
using System.Security.Claims;
using System.Web;
using JWT.Algorithms;
using JWT.Builder;
using WebMatrix.WebData;

namespace Application.Core.Helpers
{
    public static class UserContext
    {
        public static string Name
        {
            get { EnsureRequestIdentity(); return HttpContext.Current?.Items["UserContext.Name"] as string; }
            set => HttpContext.Current.Items["UserContext.Name"] = value;
        }

        public static string Id
        {
            get { EnsureRequestIdentity(); return HttpContext.Current?.Items["UserContext.Id"] as string; }
            set => HttpContext.Current.Items["UserContext.Id"] = value;
        }

        public static string Role
        {
            get { EnsureRequestIdentity(); return HttpContext.Current?.Items["UserContext.Role"] as string; }
            set => HttpContext.Current.Items["UserContext.Role"] = value;
        }

        public static int CurrentUserId
        {
            get
            {
                if (int.TryParse(Id, out var userId) && userId > 0) return userId;
                var formsUserId = WebSecurity.CurrentUserId;
                if (formsUserId > 0) return formsUserId;
                throw new HttpException(401, "Authentication is required.");
            }
        }

        public static string CurrentUserName =>
            string.IsNullOrEmpty(WebSecurity.CurrentUserName) ? Name : WebSecurity.CurrentUserName;

        private static void EnsureRequestIdentity()
        {
            var context = HttpContext.Current;
            if (context == null || context.Items["UserContext.Id"] != null) return;
            var token = context.Request.Cookies["Authorization"]?.Value;
            if (string.IsNullOrWhiteSpace(token))
            {
                token = context.Request.Headers["Authorization"];
                if (token != null && token.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                    token = token.Substring(7);
            }
            if (string.IsNullOrWhiteSpace(token)) return;
            try
            {
                var json = new JwtBuilder()
                    .WithSecret(ConfigurationManager.AppSettings["jwt:secret"])
                    .WithAlgorithm(new HMACSHA256Algorithm())
                    .MustVerifySignature()
                    .Decode<IDictionary<string, string>>(token.Trim());
                if (!json.TryGetValue("id", out var id) || !int.TryParse(id, out var userId) || userId <= 0)
                    throw new HttpException(401, "Invalid user identity.");
                json.TryGetValue(ClaimsIdentity.DefaultNameClaimType, out var name);
                json.TryGetValue(ClaimsIdentity.DefaultRoleClaimType, out var role);
                Name = name;
                Role = role;
                Id = id;
            }
            catch (Exception ex)
            {
                throw new HttpException(401, "Invalid or expired authentication token.", ex);
            }
        }
    }
}
