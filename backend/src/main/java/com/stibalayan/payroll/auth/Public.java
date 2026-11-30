package com.stibalayan.payroll.auth;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Put on a controller class or method to say it's deliberately reachable
 * without logging in (e.g. login itself). {@link AuthInterceptor} rejects any
 * endpoint that has neither this nor {@link RequireModule} with 401, so
 * forgetting to annotate a new controller fails closed instead of exposing it.
 */
@Target({ElementType.TYPE, ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface Public {
}
